import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const root = fileURLToPath(new URL("../", import.meta.url));
const envPath = resolve(root, ".env.production");
const keys = [
  "NODE_IMAGE",
  "NGINX_IMAGE",
  "POSTGRES_IMAGE",
  "REDIS_IMAGE",
  "PUBLIC_HOST",
  "ADMIN_HOST",
  "POSTGRES_PASSWORD",
  "REDIS_PASSWORD",
  "AUTH_JWT_SECRET",
  "AUTH_CSRF_SECRET",
  "S3_ENDPOINT",
  "S3_REGION",
  "S3_BUCKET",
  "S3_ACCESS_KEY",
  "S3_SECRET_KEY",
  "S3_FORCE_PATH_STYLE",
];
const secretKeys = ["POSTGRES_PASSWORD", "REDIS_PASSWORD", "AUTH_JWT_SECRET", "AUTH_CSRF_SECRET"];
const imagePatterns = {
  NODE_IMAGE: /^node:24\.\d+\.\d+-bookworm-slim(?:@sha256:[a-f0-9]{64})?$/,
  NGINX_IMAGE: /^nginx:1\.\d+(?:\.\d+)?-alpine(?:@sha256:[a-f0-9]{64})?$/,
  POSTGRES_IMAGE: /^postgres:17(?:\.\d+)?-alpine(?:@sha256:[a-f0-9]{64})?$/,
  REDIS_IMAGE: /^redis:7\.4(?:\.\d+)?-alpine(?:@sha256:[a-f0-9]{64})?$/,
};

function validHost(value, fixture) {
  return (
    typeof value === "string" &&
    value.length <= 253 &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(value) &&
    (fixture || !/\.(?:invalid|test|localhost|local|example)$/.test(value)) &&
    (fixture || !/(^|\.)example\.(?:com|org|net)$/.test(value))
  );
}

export function validateProductionEnv(source, { fixture = false } = {}) {
  const invalid = new Set();
  for (const key of Object.keys(source)) if (!keys.includes(key)) invalid.add("unknown field");
  for (const key of keys) {
    if (typeof source[key] !== "string" || source[key].length === 0) invalid.add(key);
  }
  for (const [key, pattern] of Object.entries(imagePatterns)) {
    if (!pattern.test(source[key] ?? "")) invalid.add(key);
  }
  for (const key of ["PUBLIC_HOST", "ADMIN_HOST"]) {
    if (!validHost(source[key], fixture)) invalid.add(key);
  }
  if (source.PUBLIC_HOST === source.ADMIN_HOST) invalid.add("distinct application hosts");
  for (const key of secretKeys) {
    if (!/^[a-f0-9]{64}$/.test(source[key] ?? "") || /^(.)\1+$/.test(source[key] ?? "")) {
      invalid.add(key);
    }
  }
  if (new Set(secretKeys.map((key) => source[key])).size !== secretKeys.length) {
    invalid.add("distinct signing and service secrets");
  }
  try {
    const endpoint = new URL(source.S3_ENDPOINT);
    if (
      endpoint.protocol !== "https:" ||
      endpoint.origin !== source.S3_ENDPOINT ||
      !validHost(endpoint.hostname, fixture) ||
      endpoint.port ||
      endpoint.hostname === source.PUBLIC_HOST ||
      endpoint.hostname === source.ADMIN_HOST
    )
      invalid.add("S3_ENDPOINT");
  } catch {
    invalid.add("S3_ENDPOINT");
  }
  if (!/^[a-z0-9-]{1,64}$/.test(source.S3_REGION ?? "")) invalid.add("S3_REGION");
  if (!/^[a-z][a-z0-9-]{1,61}[a-z0-9]$/.test(source.S3_BUCKET ?? "")) invalid.add("S3_BUCKET");
  for (const key of ["S3_ACCESS_KEY", "S3_SECRET_KEY"]) {
    if (!/^[A-Za-z0-9_+/=.-]{12,256}$/.test(source[key] ?? "")) invalid.add(key);
  }
  if (source.S3_ACCESS_KEY === source.S3_SECRET_KEY) invalid.add("distinct S3 credentials");
  if (!["true", "false"].includes(source.S3_FORCE_PATH_STYLE)) invalid.add("S3_FORCE_PATH_STYLE");
  if (invalid.size) throw new Error(`Invalid production fields: ${[...invalid].join(", ")}`);
  return Object.fromEntries(keys.map((key) => [key, source[key]]));
}

export function fixtureEnv() {
  return {
    NODE_IMAGE: "node:24.22.3-bookworm-slim",
    NGINX_IMAGE: "nginx:1.28-alpine",
    POSTGRES_IMAGE: "postgres:17-alpine",
    REDIS_IMAGE: "redis:7.4-alpine",
    PUBLIC_HOST: "site.example.invalid",
    ADMIN_HOST: "admin.example.invalid",
    ...Object.fromEntries(secretKeys.map((key) => [key, randomBytes(32).toString("hex")])),
    S3_ENDPOINT: "https://storage.example.invalid",
    S3_REGION: "us-east-1",
    S3_BUCKET: "corporate-web-media",
    S3_ACCESS_KEY: "fixture-access-key",
    S3_SECRET_KEY: "fixture-secret-key",
    S3_FORCE_PATH_STYLE: "true",
  };
}

export function composeEnvironment(parent, values) {
  const result = Object.fromEntries(
    Object.entries(parent).filter(([key]) => !key.startsWith("COMPOSE_") && !keys.includes(key)),
  );
  return { ...result, ...values };
}

function readProductionEnv() {
  const stat = statSync(envPath);
  if (!stat.isFile() || (stat.mode & 0o077) !== 0) {
    throw new Error(".env.production must be a file with owner-only permissions (chmod 600)");
  }
  return validateProductionEnv(parseEnv(readFileSync(envPath, "utf8")));
}

function init() {
  const sample = parseEnv(readFileSync(resolve(root, ".env.production.example"), "utf8"));
  for (const key of secretKeys) sample[key] = randomBytes(32).toString("hex");
  writeFileSync(envPath, `${keys.map((key) => `${key}=${sample[key] ?? ""}`).join("\n")}\n`, {
    mode: 0o600,
    flag: "wx",
  });
  console.log("[PRODUCTION] Created .env.production; fill real hosts and S3 configuration");
}

function requireConfirmation() {
  if (process.env.PRODUCTION_OPERATION_CONFIRMED !== "true") {
    throw new Error(
      "Set PRODUCTION_OPERATION_CONFIRMED=true for an intentional production operation",
    );
  }
}

function requireTls() {
  for (const name of ["fullchain.pem", "privkey.pem"]) {
    if (!statSync(resolve(root, "secrets/production/tls", name)).isFile()) {
      throw new Error("Production TLS certificate and key files are required");
    }
  }
}

function runCompose(values, project, args) {
  const result = spawnSync(
    "docker",
    [
      "compose",
      "--project-name",
      project,
      "--project-directory",
      root,
      "--env-file",
      "/dev/null",
      "-f",
      resolve(root, "compose.production.yml"),
      ...args,
    ],
    { cwd: root, env: composeEnvironment(process.env, values), stdio: "inherit" },
  );
  if (result.error || result.status !== 0) throw new Error("Docker Compose operation failed");
}

function main() {
  const [command, ...extra] = process.argv.slice(2);
  if (extra.length) throw new Error("Unexpected arguments");
  if (command === "init") return init();
  const fixture = command === "fixture-config" || command === "fixture-build";
  const commands = {
    "fixture-config": ["--profile", "ops", "config", "--quiet"],
    "fixture-build": ["--profile", "ops", "build"],
    config: ["--profile", "ops", "config", "--quiet"],
    build: ["--profile", "ops", "build"],
    migrate: ["--profile", "ops", "run", "--rm", "migrate"],
    seed: [
      "--profile",
      "ops",
      "run",
      "--rm",
      "migrate",
      "pnpm",
      "exec",
      "prisma",
      "db",
      "seed",
      "--config",
      "prisma7.config.ts",
    ],
    up: ["up", "-d", "--no-build", "--wait", "--wait-timeout", "180"],
    ps: ["ps"],
    down: ["down"],
  };
  if (!Object.hasOwn(commands, command)) throw new Error("Unknown production command");
  const values = fixture
    ? validateProductionEnv(fixtureEnv(), { fixture: true })
    : readProductionEnv();
  if (["migrate", "seed", "up", "down"].includes(command)) requireConfirmation();
  if (command === "up") {
    requireTls();
    runCompose(values, "corporate-web-production", [
      "--profile",
      "ops",
      "run",
      "--rm",
      "migrate",
      "pnpm",
      "db:migrate:status",
    ]);
  }
  runCompose(
    values,
    fixture ? "corporate-web-production-buildcheck" : "corporate-web-production",
    commands[command],
  );
  console.log(`[PRODUCTION] PASS: ${command}`);
}

if (
  process.argv[1] &&
  existsSync(process.argv[1]) &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    main();
  } catch (error) {
    // Do not include raw environment, spawned command output or exception objects.
    console.error(
      "[PRODUCTION] FAIL:",
      error instanceof Error && error.message.startsWith("Invalid production fields:")
        ? error.message
        : "Check command, configuration, permissions, TLS files and Docker output",
    );
    process.exitCode = 1;
  }
}
