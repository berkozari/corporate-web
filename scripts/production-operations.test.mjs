import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync, chmodSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  checkHttp,
  healthPlan,
  parseServiceStatus,
  validateBackupManifest,
  verifyBackup,
} from "./production-operations.mjs";

const sample = Buffer.from("synthetic archive contents");
const manifest = {
  schemaVersion: 1,
  postgresMajor: 17,
  kind: "fixture",
  imageId: `sha256:${"a".repeat(64)}`,
  migrations: [
    "20261202081336_initial_system_settings",
    "20261208065935_add_authentication_models",
  ],
  createdAt: "2026-12-17T12:00:00.000Z",
  bytes: sample.length,
  sha256: createHash("sha256").update(sample).digest("hex"),
};
const rows = [
  "postgres",
  "redis",
  "api",
  "worker",
  "media-worker",
  "publication-worker",
  "admin",
  "web",
  "proxy",
].map((Service) => ({
  Service,
  State: "running",
  Health: ["postgres", "redis", "api", "admin", "web"].includes(Service) ? "healthy" : "",
}));
const plan = healthPlan({
  PUBLIC_HOST: "site.example.invalid",
  ADMIN_HOST: "admin.example.invalid",
});

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "database-recovery-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "database.dump"), sample, { mode: 0o600 });
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest), { mode: 0o600 });
  return dir;
}

function response(item, overrides = {}) {
  const headers = new Headers(
    item.location
      ? { location: item.location }
      : { "strict-transport-security": "max-age=31536000" },
  );
  return new Response(
    JSON.stringify(overrides.body ?? { success: true, data: { status: "ready" } }),
    { status: overrides.status ?? item.status, headers: overrides.headers ?? headers },
  );
}

test("validates PostgreSQL 17 manifest and sorted applied migrations", () => {
  assert.deepEqual(validateBackupManifest(manifest), manifest);
  for (const changes of [
    { postgresMajor: 16 },
    { kind: "unknown" },
    { bytes: 0 },
    { imageId: "postgres:latest" },
    { sha256: "bad" },
    { createdAt: "bad" },
    { extra: true },
  ])
    assert.throws(() => validateBackupManifest({ ...manifest, ...changes }));
});

test("rejects malformed, duplicate, empty and unsorted migrations", () => {
  for (const migrations of [
    [],
    ["bad"],
    [manifest.migrations[0], manifest.migrations[0]],
    [...manifest.migrations].reverse(),
  ])
    assert.throws(() => validateBackupManifest({ ...manifest, migrations }));
});

test("verifies private archive bytes and SHA-256", async (t) => {
  assert.deepEqual(await verifyBackup(fixture(t)), manifest);
});

test("rejects changed archive with same size", async (t) => {
  const dir = fixture(t);
  writeFileSync(join(dir, "database.dump"), Buffer.alloc(sample.length));
  await assert.rejects(verifyBackup(dir), /checksum/);
});

test("rejects world-readable backup and symlink", async (t) => {
  const dir = fixture(t);
  const file = join(dir, "database.dump");
  chmodSync(file, 0o644);
  await assert.rejects(verifyBackup(dir), /private/);
  rmSync(file);
  symlinkSync(join(dir, "manifest.json"), file);
  await assert.rejects(verifyBackup(dir), /private/);
});

test("accepts Compose JSON array and JSON lines", () => {
  assert.equal(parseServiceStatus(JSON.stringify(rows)), 9);
  assert.equal(parseServiceStatus(rows.map((row) => JSON.stringify(row)).join("\n")), 9);
});

test("rejects missing, duplicated, stopped or unhealthy services", () => {
  for (const bad of [
    rows.slice(1),
    [...rows, rows[0]],
    rows.map((row) => (row.Service === "worker" ? { ...row, State: "exited" } : row)),
    rows.map((row) => (row.Service === "api" ? { ...row, Health: "starting" } : row)),
  ])
    assert.throws(() => parseServiceStatus(JSON.stringify(bad)));
});

test("requires explicit public API denial, localized pages, redirects and admin readiness", async () => {
  assert.equal(plan.length, 7);
  assert.equal(
    plan.find((item) => item.url === "https://site.example.invalid/api/v1/health/ready").status,
    404,
  );
  assert.equal(
    await checkHttp(plan, async (url, options) => {
      assert.equal(options.redirect, "manual");
      return response(plan.find((item) => item.url === url));
    }),
    7,
  );
});

test("rejects wrong redirect, status, HSTS or readiness payload", async () => {
  for (const [index, overrides] of [
    [0, { headers: { location: "https://wrong.invalid/en" } }],
    [4, { status: 200 }],
    [2, { headers: {} }],
    [6, { body: { success: true, data: { status: "not-ready" } } }],
  ]) {
    const item = plan[index];
    await assert.rejects(checkHttp([item], async () => response(item, overrides)));
  }
});
