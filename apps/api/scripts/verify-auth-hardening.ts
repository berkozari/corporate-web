import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { consumeLoginAttempt, createLoginAttemptLimiter } from "../src/lib/login-rate-limit.js";
import { AppError } from "../src/utils/app-error.js";

const markers = {
  authorization: "HARDENING_FIXTURE_AUTHORIZATION",
  cookie: "HARDENING_FIXTURE_COOKIE",
  csrf: "HARDENING_FIXTURE_CSRF",
  query: "HARDENING_FIXTURE_QUERY",
  password: "HARDENING_FIXTURE_PASSWORD",
};
let passed = 0;
function check(label: string) {
  passed++;
  console.log(`[AUTH_HARDENING] PASS: ${label}`);
}
function freshPrefix(): string {
  const hex = randomBytes(4).toString("hex");
  return `2001:db8:${hex.slice(0, 4)}:${hex.slice(4)}`;
}
async function logChild() {
  const app = createApp();
  assert.equal(app.get("trust proxy"), false);
  const origin = env.CORS_ORIGINS[0];
  assert.ok(origin);
  const response = await request(app)
    .post(`/api/v1/auth/login?probe=${markers.query}`)
    .set("Origin", origin)
    .set("Authorization", `Bearer ${markers.authorization}`)
    .set("Cookie", `corporate_web_refresh=${markers.cookie}`)
    .set("X-CSRF-Token", markers.csrf)
    .send({ email: "fixture@example.invalid", password: markers.password })
    .expect(403);
  const requestId: unknown = response.headers["x-request-id"];
  assert.equal(typeof requestId, "string");
  console.log(JSON.stringify({ authHardeningRequestId: requestId }));
}
async function main() {
  const prefix = freshPrefix();
  const differentPrefix = freshPrefix();
  const email = `verification-${randomUUID()}@example.invalid`;
  for (let i = 0; i < 10; i++) {
    assert.equal(
      await consumeLoginAttempt(`${prefix}::1`, i % 2 === 0 ? email : ` ${email.toUpperCase()} `),
      0,
    );
  }
  const retry = await consumeLoginAttempt(`${differentPrefix}::1`, email);
  assert.ok(retry > 0 && retry <= 900);
  check("Account limit survives case, whitespace and IP changes");

  const network = freshPrefix();
  for (let i = 0; i < 30; i++) {
    assert.equal(
      await consumeLoginAttempt(
        `${network}::${(i + 1).toString(16)}`,
        `verification-${randomUUID()}@example.invalid`,
      ),
      0,
    );
  }
  const networkRetry = await consumeLoginAttempt(
    `${network}::ffff`,
    `verification-${randomUUID()}@example.invalid`,
  );
  assert.ok(networkRetry > 0 && networkRetry <= 900);
  check("IPv6 address rotation within /64 hits one Redis bucket");
  assert.equal(
    await consumeLoginAttempt(
      `${differentPrefix}::2`,
      `verification-${randomUUID()}@example.invalid`,
    ),
    0,
  );
  check("Independent network remains usable");

  // Independent connections contend on the same synthetic account bucket.
  const parallelEmail = `verification-${randomUUID()}@example.invalid`;
  const parallelPrefix = freshPrefix();
  const limiterA = createLoginAttemptLimiter(env.REDIS_URL);
  const limiterB = createLoginAttemptLimiter(env.REDIS_URL);
  const parallel = await Promise.all(
    Array.from({ length: 12 }, (_, i) =>
      (i % 2 === 0 ? limiterA : limiterB)(
        `${parallelPrefix}::${(i + 1).toString(16)}`,
        parallelEmail,
      ),
    ),
  );
  assert.equal(parallel.filter((wait) => wait === 0).length, 10);
  assert.equal(parallel.filter((wait) => wait > 0 && wait <= 900).length, 2);
  check("Concurrent independent Redis clients enforce one account quota");

  // A private TCP endpoint accepts and closes connections without Redis.
  // No shared Redis service is stopped or modified.
  const unavailable = createServer((socket) => socket.destroy());
  await new Promise<void>((resolve, reject) => {
    unavailable.once("error", reject);
    unavailable.listen(0, "127.0.0.1", resolve);
  });
  try {
    const address = unavailable.address();
    assert.ok(address && typeof address !== "string");
    const limit = createLoginAttemptLimiter(`redis://127.0.0.1:${address.port}`);
    await assert.rejects(
      () => limit("127.0.0.1", email),
      (error: unknown) =>
        error instanceof AppError &&
        error.statusCode === 503 &&
        error.code === "SERVICE_UNAVAILABLE",
    );
    check("Actual Redis transport failure is fail-closed");
  } finally {
    await new Promise<void>((resolve, reject) =>
      unavailable.close((error) => (error ? reject(error) : resolve())),
    );
  }

  const child = spawnSync(
    process.execPath,
    ["--import", "tsx", fileURLToPath(import.meta.url), "--log-child"],
    {
      encoding: "utf8",
      timeout: 20000,
      maxBuffer: 2 * 1024 * 1024,
      env: { ...process.env, NODE_ENV: "production", LOG_LEVEL: "info", TRUSTED_PROXY_IPS: "" },
    },
  );
  assert.equal(child.status, 0, "Logging subprocess failed");
  const output = `${child.stdout ?? ""}\n${child.stderr ?? ""}`;
  const records = (child.stdout ?? "").split("\n").flatMap((line) => {
    try {
      return [JSON.parse(line) as Record<string, unknown>];
    } catch {
      return [];
    }
  });
  const correlation = records.find((record) => typeof record?.authHardeningRequestId === "string");
  assert.ok(correlation);
  const completion = records.some((record) => {
    const req = record?.req as { id?: unknown; method?: unknown } | undefined;
    const res = record?.res as { statusCode?: unknown } | undefined;
    return (
      req?.id === correlation.authHardeningRequestId &&
      req?.method === "POST" &&
      res?.statusCode === 403 &&
      typeof record.responseTime === "number"
    );
  });
  assert.ok(completion, "Correlated HTTP completion log missing");
  check("Production request log correlated with actual response and proxy trust disabled");
  for (const [name, value] of Object.entries(markers)) {
    assert.ok(!output.includes(value), `Sensitive ${name} marker appeared in logs`);
    check(`Sensitive ${name} marker excluded`);
  }
  assert.equal(passed, 11);
  console.log(`[AUTH_HARDENING] ${passed}/11 checks passed`);
}
const operation = process.argv.includes("--log-child") ? logChild : main;
operation().catch((error: unknown) => {
  // Do not dump assertions, raw responses, connection URLs or captured logs.
  console.error("[AUTH_HARDENING] FAIL", {
    errorName: error instanceof Error ? error.name : "UnknownError",
    completedChecks: passed,
  });
  process.exitCode = 1;
});
