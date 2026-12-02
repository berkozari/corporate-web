import assert from "node:assert/strict";

const baseUrl = process.env.API_BASE_URL ?? "http://127.0.0.1:4000";

const expectUnready = process.argv.includes("--unready");

let passed = 0;

function pass(message) {
  passed++;

  console.log(`[READINESS_SMOKE] PASS: ${message}`);
}

try {
  const readiness = await fetch(`${baseUrl}/api/v1/health/ready`, {
    signal: AbortSignal.timeout(5000),
  });

  assert.equal(readiness.status, expectUnready ? 503 : 200);

  pass("Readiness HTTP status");

  const body = await readiness.json();

  if (expectUnready) {
    assert.equal(body.success, false);
    assert.equal(body.error.code, "SERVICE_UNAVAILABLE");
    assert.equal(body.error.message, "Service temporarily unavailable");
  } else {
    assert.deepEqual(body, {
      success: true,
      data: {
        status: "ready",
      },
    });
  }

  pass("Readiness response contract");

  assert.equal(readiness.headers.get("cache-control"), "no-store");

  pass("Readiness cache policy");

  const liveness = await fetch(`${baseUrl}/api/v1/health/live`, {
    signal: AbortSignal.timeout(5000),
  });

  assert.equal(liveness.status, 200);

  pass("Independent liveness endpoint");
} catch (error) {
  console.error("[READINESS_SMOKE] FAIL:", error instanceof Error ? error.name : "UnknownError");

  process.exitCode = 1;
}

console.log(`[READINESS_SMOKE] ${passed}/4 checks passed`);

if (passed !== 4) {
  process.exitCode = 1;
}
