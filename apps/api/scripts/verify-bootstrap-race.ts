import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import { env } from "../src/config/env.js";

const prefix = "corp_bootstrap_race_";
const namePattern = /^corp_bootstrap_race_[a-f0-9]{24}$/;
function check(label: string) {
  console.log(`[BOOTSTRAP_RACE] PASS: ${label}`);
}
function run(command: string, args: string[], databaseUrl: string) {
  const result = spawnSync(command, args, {
    env: { ...process.env, DATABASE_URL: databaseUrl, DATABASE_POOL_MAX: "4" },
    encoding: "utf8",
    timeout: 120_000,
    stdio: "pipe",
  });
  assert.ok(
    !result.error && result.status === 0,
    `${command} failed (exit=${result.status ?? "unknown"})`,
  );
  return result.stdout;
}
function local(url: URL) {
  assert.ok(
    env.NODE_ENV !== "production" &&
      ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) &&
      url.port === "5435",
    "Only local development PostgreSQL on port 5435 is supported",
  );
}
async function child() {
  const url = new URL(env.DATABASE_URL);
  local(url);
  assert.ok(namePattern.test(url.pathname.slice(1)), "Isolated bootstrap database required");
  const { prisma, connectDatabase, disconnectDatabase } = await import("../src/lib/prisma.js");
  const { PrismaUserRepository } = await import("../src/repositories/user.repository.js");
  const { hashPassword } = await import("../src/lib/password.js");
  try {
    await connectDatabase();
    assert.equal(await prisma.user.count(), 0);
    const candidates = [0, 1].map(() => ({
      email: `bootstrap-${randomUUID()}@example.invalid`,
      displayName: "Bootstrap Race",
      passwordHash: "",
    }));
    await Promise.all(
      candidates.map(async (candidate) => {
        candidate.passwordHash = await hashPassword(randomBytes(32).toString("hex"));
      }),
    );
    await Promise.all(
      candidates.map((candidate) => new PrismaUserRepository().bootstrapInitialAdmin(candidate)),
    );
    assert.equal(await prisma.user.count({ where: { role: "ADMIN" } }), 1);
    assert.equal(await prisma.user.count(), 1);
    const winner = await prisma.user.findFirstOrThrow({ where: { role: "ADMIN" } });
    assert.ok(
      candidates.some(
        (candidate) =>
          candidate.email === winner.email && candidate.passwordHash === winner.passwordHash,
      ),
    );
    console.log("[BOOTSTRAP_RACE_CHILD] PASS");
  } finally {
    await disconnectDatabase();
  }
}
async function parent() {
  const base = new URL(env.DATABASE_URL);
  local(base);
  assert.ok(
    ["corporate_web", "corporate_web_test"].includes(base.pathname.slice(1)),
    "Expected local corporate-web database",
  );
  const db = prefix + randomBytes(12).toString("hex");
  assert.ok(namePattern.test(db));
  const isolated = new URL(base);
  isolated.pathname = `/${db}`;
  const maintenance = new URL(base);
  maintenance.pathname = "/postgres";
  const client = new Client({
    connectionString: maintenance.toString(),
    connectionTimeoutMillis: 5000,
  });
  let created = false;
  try {
    await client.connect();
    await client.query(`CREATE DATABASE "${db}"`);
    created = true;
    check("New isolated PostgreSQL database created");
    run(
      "pnpm",
      ["exec", "prisma", "migrate", "deploy", "--config", "prisma7.config.ts"],
      isolated.toString(),
    );
    check("Existing migrations applied to isolated database");
    const result = run(
      "pnpm",
      ["exec", "tsx", fileURLToPath(import.meta.url), "--race-child"],
      isolated.toString(),
    );
    assert.ok(result.includes("[BOOTSTRAP_RACE_CHILD] PASS"));
    check("Concurrent bootstrap creates exactly one ADMIN");
  } finally {
    try {
      if (created) {
        await client.query(`DROP DATABASE "${db}" WITH (FORCE)`);
        const result = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [db]);
        assert.equal(result.rowCount, 0);
        check("Isolated database removed");
      }
    } finally {
      await client.end();
    }
  }
  console.log("[BOOTSTRAP_RACE] 4/4 checks passed");
}
(process.argv.includes("--race-child") ? child() : parent()).catch((error: unknown) => {
  console.error("[BOOTSTRAP_RACE] FAIL", {
    errorName: error instanceof Error ? error.name : "UnknownError",
  });
  process.exitCode = 1;
});
