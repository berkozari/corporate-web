import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
  closeSync,
  createReadStream,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { composeEnvironment, fixtureEnv, validateProductionEnv } from "./production-compose.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const database = "corporate_web";
const project = "corporate-web-production";
const idPattern = /^sha256:[a-f0-9]{64}$/;
const migrationPattern = /^\d{14}_[a-z0-9_]+$/;
const requiredTables = [
  "users",
  "pages",
  "page_revisions",
  "media_assets",
  "system_settings",
  "publication_outbox",
  "_prisma_migrations",
];
const liveServices = [
  "postgres",
  "redis",
  "api",
  "worker",
  "media-worker",
  "publication-worker",
  "admin",
  "web",
  "proxy",
];
const healthServices = new Set(["postgres", "redis", "api", "admin", "web"]);
const marker = "recovery_fixture";
class OperationError extends Error {}
const assert = (condition, message) => {
  if (!condition) throw new OperationError(message);
};

export function validateBackupManifest(value) {
  assert(value && typeof value === "object" && !Array.isArray(value), "Invalid backup manifest");
  assert(
    Object.keys(value).sort().join(",") ===
      "bytes,createdAt,imageId,kind,migrations,postgresMajor,schemaVersion,sha256",
    "Unexpected backup manifest fields",
  );
  assert(
    value.schemaVersion === 1 &&
      value.postgresMajor === 17 &&
      ["fixture", "production"].includes(value.kind),
    "Unsupported backup format",
  );
  assert(
    idPattern.test(value.imageId) && /^[a-f0-9]{64}$/.test(value.sha256),
    "Invalid backup digest",
  );
  assert(Number.isSafeInteger(value.bytes) && value.bytes > 0, "Invalid backup size");
  assert(
    typeof value.createdAt === "string" && Number.isFinite(Date.parse(value.createdAt)),
    "Invalid backup timestamp",
  );
  assert(
    Array.isArray(value.migrations) &&
      value.migrations.length > 0 &&
      value.migrations.every((item) => typeof item === "string" && migrationPattern.test(item)),
    "Invalid migration inventory",
  );
  assert(
    value.migrations.join("\n") === [...new Set(value.migrations)].sort().join("\n"),
    "Duplicate or unsorted migration inventory",
  );
  return value;
}

async function hashFile(path) {
  const digest = createHash("sha256");
  let bytes = 0;
  for await (const chunk of createReadStream(path)) {
    digest.update(chunk);
    bytes += chunk.length;
  }
  return { sha256: digest.digest("hex"), bytes };
}

function privatePath(path, directory) {
  const stat = lstatSync(path);
  assert(
    !stat.isSymbolicLink() &&
      (directory ? stat.isDirectory() : stat.isFile()) &&
      (stat.mode & 0o077) === 0,
    "Backup paths must be private regular files/directories",
  );
}

export async function verifyBackup(directory) {
  privatePath(directory, true);
  const manifestPath = join(directory, "manifest.json");
  const dumpPath = join(directory, "database.dump");
  privatePath(manifestPath, false);
  privatePath(dumpPath, false);
  assert(lstatSync(manifestPath).size <= 256 * 1024, "Backup manifest too large");
  const manifest = validateBackupManifest(JSON.parse(readFileSync(manifestPath, "utf8")));
  const actual = await hashFile(dumpPath);
  assert(
    actual.sha256 === manifest.sha256 && actual.bytes === manifest.bytes,
    "Backup checksum or size mismatch",
  );
  return manifest;
}

export function parseServiceStatus(text) {
  const trimmed = text.trim();
  assert(trimmed.length > 0, "Missing Compose service status");
  const rows = trimmed.startsWith("[")
    ? JSON.parse(trimmed)
    : trimmed.split(/\r?\n/).map((line) => JSON.parse(line));
  assert(Array.isArray(rows), "Invalid Compose status");
  for (const service of liveServices) {
    const matches = rows.filter((row) => row.Service === service);
    assert(
      matches.length === 1 && matches[0].State === "running",
      `Service not running: ${service}`,
    );
    if (healthServices.has(service))
      assert(matches[0].Health === "healthy", `Service not healthy: ${service}`);
  }
  return liveServices.length;
}

export function healthPlan(values) {
  return [
    {
      url: `http://${values.PUBLIC_HOST}/en`,
      status: 308,
      location: `https://${values.PUBLIC_HOST}/en`,
    },
    {
      url: `http://${values.ADMIN_HOST}/login`,
      status: 308,
      location: `https://${values.ADMIN_HOST}/login`,
    },
    { url: `https://${values.PUBLIC_HOST}/en`, status: 200 },
    { url: `https://${values.PUBLIC_HOST}/tr`, status: 200 },
    { url: `https://${values.PUBLIC_HOST}/api/v1/health/ready`, status: 404 },
    { url: `https://${values.ADMIN_HOST}/login`, status: 200 },
    { url: `https://${values.ADMIN_HOST}/api/v1/health/ready`, status: 200, readiness: true },
  ];
}

export async function checkHttp(plan, request = fetch) {
  for (const item of plan) {
    const response = await request(item.url, {
      redirect: "manual",
      signal: AbortSignal.timeout(15000),
    });
    try {
      assert(response.status === item.status, "Unexpected edge HTTP status");
      if (item.location)
        assert(response.headers.get("location") === item.location, "Unexpected HTTPS redirect");
      if (item.url.startsWith("https:"))
        assert(
          /\bmax-age=\d+/i.test(response.headers.get("strict-transport-security") ?? ""),
          "Missing HSTS",
        );
      if (item.readiness) {
        const body = await response.json();
        assert(
          body.success === true && body.data?.status === "ready",
          "API readiness response invalid",
        );
      }
    } finally {
      if (!response.bodyUsed) await response.body?.cancel();
    }
  }
  return plan.length;
}

function docker(args, { env = process.env, input, output, timeout = 180000 } = {}) {
  const result = spawnSync("docker", args, {
    cwd: root,
    env,
    input,
    stdio: [input === undefined ? "ignore" : "pipe", output ?? "pipe", "pipe"],
    encoding: "utf8",
    timeout,
    maxBuffer: 8 * 1024 * 1024,
  });
  assert(!result.error && result.status === 0, `Docker operation failed (${args[0]})`);
  return result.stdout?.trim() ?? "";
}

function localDocker() {
  assert(
    !process.env.DOCKER_HOST && !process.env.DOCKER_CONTEXT,
    "Unset Docker endpoint overrides; use a local context",
  );
  const endpoint = docker([
    "context",
    "inspect",
    "--format",
    '{{(index .Endpoints "docker").Host}}',
  ]);
  assert(endpoint.startsWith("unix://"), "Only local Unix-socket Docker contexts are supported");
}

function productionValues() {
  assert(process.env.PRODUCTION_OPERATION_CONFIRMED === "true", "Production confirmation required");
  const path = join(root, ".env.production");
  privatePath(path, false);
  return validateProductionEnv(parseEnv(readFileSync(path, "utf8")));
}

function compose(values, args) {
  return docker(
    [
      "compose",
      "--project-name",
      project,
      "--project-directory",
      root,
      "--env-file",
      "/dev/null",
      "-f",
      join(root, "compose.production.yml"),
      ...args,
    ],
    { env: composeEnvironment(process.env, values) },
  );
}

function containerId(value) {
  assert(/^[a-f0-9]{64}$/.test(value), "Invalid container identity");
  return value;
}

const pgAuth = ["sh", "-ec", 'export PGPASSWORD="$POSTGRES_PASSWORD"; exec "$@"', "sh"];

function sql(id, query) {
  return docker([
    "exec",
    id,
    ...pgAuth,
    "psql",
    "-X",
    "-v",
    "ON_ERROR_STOP=1",
    "-A",
    "-t",
    "-U",
    database,
    "-d",
    database,
    "-c",
    query,
  ]);
}

function inventory(id) {
  const major = sql(id, "SELECT current_setting('server_version_num')::int / 10000");
  assert(major === "17", "Expected PostgreSQL 17");
  assert(
    sql(
      id,
      "SELECT count(*) FROM public._prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL",
    ) === "0",
    "Unfinished Prisma migrations",
  );
  const names = sql(
    id,
    "SELECT migration_name FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name",
  ).split("\n");
  assert(
    names.length > 0 &&
      names.every((name) => migrationPattern.test(name)) &&
      new Set(names).size === names.length,
    "Invalid applied migrations",
  );
  const tables = new Set(
    sql(id, "SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname = 'public'").split("\n"),
  );
  assert(
    requiredTables.every((table) => tables.has(table)),
    "Required schema tables missing",
  );
  return names;
}

async function createBackup(id, imageId, kind, directory) {
  const migrations = inventory(id);
  const dump = join(directory, "database.dump");
  const fd = openSync(dump, "wx", 0o600);
  try {
    docker(
      [
        "exec",
        id,
        ...pgAuth,
        "pg_dump",
        "-U",
        database,
        "-d",
        database,
        "--format=custom",
        "--no-owner",
        "--no-privileges",
      ],
      { output: fd, timeout: 900000 },
    );
  } finally {
    closeSync(fd);
  }
  assert(
    inventory(id).join("\n") === migrations.join("\n"),
    "Migration inventory changed during backup",
  );
  const manifest = validateBackupManifest({
    schemaVersion: 1,
    postgresMajor: 17,
    kind,
    imageId,
    migrations,
    createdAt: new Date().toISOString(),
    ...(await hashFile(dump)),
  });
  writeFileSync(join(directory, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, {
    mode: 0o600,
    flag: "wx",
  });
  return verifyBackup(directory);
}

async function postgresFixture(imageId, containers) {
  assert(idPattern.test(imageId), "Invalid PostgreSQL image identity");
  const name = `database-recovery-${randomBytes(12).toString("hex")}`;
  const password = randomBytes(32).toString("hex");
  const id = containerId(
    docker(
      [
        "run",
        "-d",
        "--pull",
        "never",
        "--name",
        name,
        "--network",
        "none",
        "--tmpfs",
        "/var/lib/postgresql/data:rw,nosuid,nodev",
        "--env",
        "POSTGRES_PASSWORD",
        "--env",
        `POSTGRES_USER=${database}`,
        "--env",
        `POSTGRES_DB=${database}`,
        imageId,
      ],
      { env: { ...process.env, POSTGRES_PASSWORD: password } },
    ),
  );
  containers.push(id);
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      docker(["exec", id, "pg_isready", "-h", "127.0.0.1", "-U", database, "-d", database], {
        timeout: 5000,
      });
      return { id, password };
    } catch {
      await delay(1000);
    }
  }
  throw new Error("Isolated PostgreSQL readiness timeout");
}

async function restoreCheck(directory, containers) {
  const manifest = await verifyBackup(directory);
  const image = JSON.parse(docker(["image", "inspect", manifest.imageId]));
  assert(
    Array.isArray(image) &&
      image.length === 1 &&
      image[0].Id === manifest.imageId &&
      [...(image[0].RepoTags ?? []), ...(image[0].RepoDigests ?? [])].some(
        (ref) =>
          /^postgres:(?:17(?:\.\d+)?-alpine)$/.test(ref) ||
          /^postgres@sha256:[a-f0-9]{64}$/.test(ref),
      ),
    "Load the trusted matching PostgreSQL image before restore",
  );
  const target = await postgresFixture(manifest.imageId, containers);
  // Stream the verified archive through stdin; no host directory is mounted.
  const fd = openSync(join(directory, "database.dump"), "r");
  try {
    const result = spawnSync(
      "docker",
      [
        "exec",
        "-i",
        target.id,
        ...pgAuth,
        "pg_restore",
        "--exit-on-error",
        "--no-owner",
        "--no-privileges",
        "-U",
        database,
        "-d",
        database,
      ],
      { cwd: root, stdio: [fd, "ignore", "pipe"], timeout: 900000, maxBuffer: 8 * 1024 * 1024 },
    );
    assert(!result.error && result.status === 0, "Isolated pg_restore failed");
  } finally {
    closeSync(fd);
  }
  assert(
    inventory(target.id).join("\n") === manifest.migrations.join("\n"),
    "Restored migration inventory mismatch",
  );
  if (manifest.kind === "fixture")
    assert(
      sql(target.id, `SELECT value FROM public.${marker}`) === "fixture-roundtrip",
      "Restored fixture row mismatch",
    );
  return manifest;
}

async function withContainers(work) {
  const containers = [];
  let failure;
  let failed = false;
  let result;
  try {
    result = await work(containers);
  } catch (error) {
    failed = true;
    failure = error;
  }
  let cleanupFailed = false;
  for (const id of containers.reverse()) {
    try {
      docker(["rm", "-f", "-v", id]);
    } catch {
      cleanupFailed = true;
    }
  }
  assert(!cleanupFailed, "Isolated container cleanup failed; inspect database-recovery containers");
  if (failed) throw failure;
  return result;
}

function backupRoot() {
  const path = join(root, "backups");
  if (!existsSync(path)) mkdirSync(path, { mode: 0o700 });
  privatePath(path, true);
  return path;
}

function selectedBackup(argument) {
  assert(
    typeof argument === "string" && /^production-[A-Za-z0-9_-]+$/.test(argument),
    "Provide the production backup directory name only",
  );
  return join(backupRoot(), argument);
}

async function fixtureRecovery() {
  assert(process.env.DATABASE_RECOVERY_CONFIRMED === "true", "Recovery confirmation required");
  localDocker();
  const image = fixtureEnv().POSTGRES_IMAGE;
  let imageId;
  try {
    imageId = docker(["image", "inspect", "--format", "{{.Id}}", image]);
  } catch {
    docker(["pull", image], { timeout: 600000 });
    imageId = docker(["image", "inspect", "--format", "{{.Id}}", image]);
  }
  const migrateImage = docker([
    "image",
    "inspect",
    "--format",
    "{{.Id}}",
    "corporate-web-production-buildcheck-migrate:latest",
  ]);
  assert(idPattern.test(imageId) && idPattern.test(migrateImage), "Fixture images unavailable");
  const directory = mkdtempSync(join(backupRoot(), "fixture-"));
  try {
    const result = await withContainers(async (containers) => {
      const source = await postgresFixture(imageId, containers);
      const url = `postgresql://${database}:${source.password}@127.0.0.1:5432/${database}?schema=public`;
      docker(
        [
          "run",
          "--rm",
          "--pull",
          "never",
          "--network",
          `container:${source.id}`,
          "--env",
          "DATABASE_URL",
          migrateImage,
        ],
        { env: { ...process.env, DATABASE_URL: url }, timeout: 600000 },
      );
      const expected = readdirSync(join(root, "apps/api/prisma/migrations"), {
        withFileTypes: true,
      })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort();
      assert(
        inventory(source.id).join("\n") === expected.join("\n"),
        "Fixture migration set mismatch",
      );
      sql(
        source.id,
        `CREATE TABLE public.${marker} (value text NOT NULL); INSERT INTO public.${marker} VALUES ('fixture-roundtrip')`,
      );
      await createBackup(source.id, imageId, "fixture", directory);
      return restoreCheck(directory, containers);
    });
    return result;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

async function main() {
  const [command, argument, ...extra] = process.argv.slice(2);
  assert(
    extra.length === 0 &&
      (["verify", "restore-check"].includes(command) ? !!argument : argument === undefined),
    "Invalid arguments",
  );
  if (command === "fixture-recovery") {
    const manifest = await fixtureRecovery();
    console.log(
      `[PRODUCTION_RECOVERY] PASS: ${manifest.migrations.length} migrations; fixture row restored; SHA-256 verified; isolated containers removed`,
    );
  } else if (command === "backup") {
    const values = productionValues();
    localDocker();
    const id = containerId(compose(values, ["ps", "--status", "running", "-q", "postgres"]));
    const imageId = docker(["inspect", "--format", "{{.Image}}", id]);
    const directory = mkdtempSync(join(backupRoot(), "production-"));
    try {
      const manifest = await createBackup(id, imageId, "production", directory);
      console.log(
        `[PRODUCTION_BACKUP] PASS: ${directory.split("/").at(-1)}; ${manifest.bytes} bytes; SHA-256 verified`,
      );
    } catch (error) {
      rmSync(directory, { recursive: true, force: true });
      throw error;
    }
  } else if (command === "verify") {
    const manifest = await verifyBackup(selectedBackup(argument));
    console.log(`[PRODUCTION_BACKUP] PASS: ${manifest.bytes} bytes; SHA-256 verified`);
  } else if (command === "restore-check") {
    assert(process.env.DATABASE_RECOVERY_CONFIRMED === "true", "Recovery confirmation required");
    localDocker();
    const manifest = await withContainers((containers) =>
      restoreCheck(selectedBackup(argument), containers),
    );
    console.log(
      `[PRODUCTION_RECOVERY] PASS: ${manifest.migrations.length} migrations; isolated restore verified`,
    );
  } else if (command === "health") {
    const values = productionValues();
    localDocker();
    assert(
      process.env.NODE_TLS_REJECT_UNAUTHORIZED !== "0",
      "TLS certificate verification must remain enabled",
    );
    const count = parseServiceStatus(compose(values, ["ps", "--all", "--format", "json"]));
    const checks = await checkHttp(healthPlan(values));
    console.log(
      `[PRODUCTION_HEALTH] PASS: ${count} running services; ${checks} edge HTTP/TLS checks`,
    );
  } else throw new Error("Unknown operations command");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(
      "[PRODUCTION_OPERATIONS] FAIL:",
      error instanceof OperationError
        ? error.message
        : "Check command, backup permissions, Docker and TLS; raw errors are intentionally suppressed",
    );
    process.exitCode = 1;
  });
}
