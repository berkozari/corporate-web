import assert from "node:assert/strict";
import test from "node:test";
import { createSmokeEnv } from "../apps/api/scripts/run-page-http-smoke.mjs";
const local = {
  NODE_ENV: "development",
  DATABASE_URL: "postgresql://u:p@127.0.0.1:5435/corporate_web",
  REDIS_URL: "redis://127.0.0.1:6382/0",
  AUTH_CSRF_SECRET: "a".repeat(64),
  AUTH_JWT_SECRET: "b".repeat(64),
};
test("fresh independent 256-bit HMAC keys", () => {
  const a = createSmokeEnv(local),
    b = createSmokeEnv(local);
  assert.match(a.AUTH_CSRF_SECRET, /^[a-f0-9]{64}$/);
  assert.notEqual(a.AUTH_CSRF_SECRET, b.AUTH_CSRF_SECRET);
  assert.equal(a.PAGE_SMOKE_CSRF_KEY, a.AUTH_CSRF_SECRET);
});
test("preserves connection and JWT config; no mutation", () => {
  const a = createSmokeEnv(local);
  assert.equal(a.REDIS_URL, local.REDIS_URL);
  assert.equal(a.DATABASE_URL, local.DATABASE_URL);
  assert.equal(a.AUTH_JWT_SECRET, local.AUTH_JWT_SECRET);
  assert.equal(local.AUTH_CSRF_SECRET, "a".repeat(64));
});
for (const [label, patch] of Object.entries({
  production: { NODE_ENV: "production" },
  remoteRedis: { REDIS_URL: "redis://example.invalid:6382" },
  remoteDb: { DATABASE_URL: "postgresql://example.invalid:5435/corporate_web" },
  otherDb: { DATABASE_URL: "postgresql://localhost:5435/other" },
  wrongPort: { REDIS_URL: "redis://localhost:6379" },
  missing: { DATABASE_URL: undefined },
})) {
  test(`rejects ${label}`, () => assert.throws(() => createSmokeEnv({ ...local, ...patch })));
}
