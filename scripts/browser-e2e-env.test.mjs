import assert from "node:assert/strict";
import test from "node:test";
import { createBrowserEnv } from "../apps/api/scripts/browser-e2e-env.mjs";

const base = {
  CORP_017_BROWSER_CONFIRMED: "true",
  DATABASE_URL: "postgresql://test:test@127.0.0.1:5435/corporate_web_test?schema=public",
  REDIS_URL: "redis://127.0.0.1:6382/15",
  S3_ENDPOINT: "http://127.0.0.1:9004",
};

test("requires explicit confirmation and rejects production", () => {
  for (const change of [{ CORP_017_BROWSER_CONFIRMED: "false" }, { NODE_ENV: "production" }]) {
    assert.throws(() => createBrowserEnv({ ...base, ...change }));
  }
});

test("rejects normal, remote and redirected data targets", () => {
  for (const change of [
    { DATABASE_URL: base.DATABASE_URL.replace("corporate_web_test", "corporate_web") },
    { DATABASE_URL: base.DATABASE_URL.replace("127.0.0.1", "example.invalid") },
    { DATABASE_URL: base.DATABASE_URL.replace("schema=public", "schema=other") },
    { DATABASE_URL: `${base.DATABASE_URL}&host=example.invalid` },
    { REDIS_URL: "redis://example.invalid:6382/15" },
    { S3_ENDPOINT: "https://example.invalid" },
  ])
    assert.throws(() => createBrowserEnv({ ...base, ...change }));
});

test("isolates auth keys and disables side effects without mutating input", () => {
  const input = { ...base, EMAIL_OUTBOX_ENABLED: "true", TRUSTED_PROXY_IPS: "127.0.0.1" };
  const first = createBrowserEnv(input);
  const second = createBrowserEnv(input);
  assert.equal(first.NODE_ENV, "test");
  assert.equal(first.EMAIL_OUTBOX_ENABLED, "false");
  assert.equal(first.CONTACT_CAREER_RETENTION_ENABLED, "false");
  assert.equal(first.TRUSTED_PROXY_IPS, "");
  assert.notEqual(first.AUTH_JWT_SECRET, first.AUTH_CSRF_SECRET);
  assert.notEqual(first.AUTH_CSRF_SECRET, second.AUTH_CSRF_SECRET);
  assert.match(first.AUTH_CSRF_SECRET, /^[a-f0-9]{64}$/);
  assert.equal(input.EMAIL_OUTBOX_ENABLED, "true");
});
