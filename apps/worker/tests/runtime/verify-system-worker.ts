import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Queue, QueueEvents } from "bullmq";
import {
  JOB_SCHEMA_VERSION,
  SYSTEM_QUEUE_NAME,
  SYSTEM_HEALTH_JOB_NAME,
  systemHealthResultSchema,
} from "@corporate-web/contracts";

async function main() {
  assert.equal(
    process.env.WORKER_RUNTIME_CONFIRMED,
    "true",
    "Use an isolated local Redis instance",
  );
  assert.notEqual(process.env.NODE_ENV, "production");
  const host = process.env.REDIS_HOST ?? "127.0.0.1";
  assert.ok(["localhost", "127.0.0.1", "::1"].includes(host), "Local Redis required");
  assert.equal(process.env.REDIS_PORT ?? "6382", "6382");
  process.env.NODE_ENV = "test";
  process.env.QUEUE_PREFIX = `system-worker-smoke-${randomUUID()}`;
  const { env } = await import("../../src/config/env.js");
  const { createProducerConnection, createQueueEventsConnection } =
    await import("../../src/config/redis.js");
  const { createSystemWorker } = await import("../../src/queues/system.worker.js");
  const producer = createProducerConnection();
  const subscriber = createQueueEventsConnection();
  const queue = new Queue(SYSTEM_QUEUE_NAME, { connection: producer, prefix: env.QUEUE_PREFIX });
  const events = new QueueEvents(SYSTEM_QUEUE_NAME, {
    connection: subscriber,
    prefix: env.QUEUE_PREFIX,
  });
  const runtime = createSystemWorker();
  let runError: unknown;
  let cleanupFailed = false;
  const run = runtime.worker.run().catch((error: unknown) => {
    runError = error;
  });
  queue.on("error", () => {});
  events.on("error", () => {});
  try {
    await Promise.all([
      queue.waitUntilReady(),
      events.waitUntilReady(),
      runtime.worker.waitUntilReady(),
    ]);
    const correlationId = randomUUID();
    const payload = {
      schemaVersion: JOB_SCHEMA_VERSION,
      type: SYSTEM_HEALTH_JOB_NAME,
      correlationId,
      createdAt: new Date().toISOString(),
      payload: { message: "synthetic fixture" },
    };
    const options = {
      jobId: correlationId,
      attempts: 3,
      removeOnComplete: false,
      removeOnFail: false,
    };
    const valid = await queue.add(SYSTEM_HEALTH_JOB_NAME, payload, options);
    const result = systemHealthResultSchema.parse(await valid.waitUntilFinished(events, 10000));
    assert.equal(result.correlationId, correlationId);
    console.log("[SYSTEM_WORKER_RUNTIME] PASS: validated job completion");
    const duplicate = await queue.add(SYSTEM_HEALTH_JOB_NAME, payload, options);
    assert.equal(duplicate.id, valid.id);
    assert.equal(await duplicate.getState(), "completed");
    assert.equal(await queue.getCompletedCount(), 1);
    console.log("[SYSTEM_WORKER_RUNTIME] PASS: retained job ID deduplication");
    for (const [name, data] of [
      [SYSTEM_HEALTH_JOB_NAME, {}],
      ["unsupported-fixture", payload],
    ] as const) {
      const rejected = await queue.add(name, data, { attempts: 3, removeOnFail: false });
      await assert.rejects(rejected.waitUntilFinished(events, 10000));
      assert.ok(rejected.id);
      const stored = await queue.getJob(rejected.id);
      assert.ok(stored);
      assert.equal(await stored.getState(), "failed");
      assert.equal(stored.attemptsMade, 1);
    }
    console.log("[SYSTEM_WORKER_RUNTIME] PASS: permanent errors do not retry");
    const nextId = randomUUID();
    const next = await queue.add(
      SYSTEM_HEALTH_JOB_NAME,
      { ...payload, correlationId: nextId },
      { jobId: nextId },
    );
    assert.equal(
      systemHealthResultSchema.parse(await next.waitUntilFinished(events, 10000)).correlationId,
      nextId,
    );
    assert.equal(runError, undefined);
    console.log("[SYSTEM_WORKER_RUNTIME] PASS: worker continues after failed jobs");
  } finally {
    try {
      await runtime.close();
      await run;
      // Only the unique prefix created by this invocation is removed.
      await queue.obliterate({ force: false });
    } finally {
      const cleanup = await Promise.allSettled([events.close(), queue.close()]);
      producer.disconnect();
      subscriber.disconnect();
      cleanupFailed = cleanup.some((result) => result.status === "rejected");
    }
  }
  if (cleanupFailed) {
    throw new Error("Fixture cleanup failed");
  }
  console.log("[SYSTEM_WORKER_RUNTIME] PASS: 4/4 runtime checks; isolated queue cleaned");
}

const timeout = setTimeout(() => {
  console.error("[SYSTEM_WORKER_RUNTIME] FAIL: timeout; inspect isolated fixture prefix");
  process.exit(1);
}, 60000);
void main()
  .catch((error: unknown) => {
    console.error("[SYSTEM_WORKER_RUNTIME] FAIL", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    process.exitCode = 1;
  })
  .finally(() => clearTimeout(timeout));
