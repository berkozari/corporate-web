import { randomUUID } from "node:crypto";

import { Queue, QueueEvents } from "bullmq";

import {
  JOB_SCHEMA_VERSION,
  SYSTEM_QUEUE_NAME,
  SYSTEM_HEALTH_JOB_NAME,
  systemHealthJobSchema,
  systemHealthResultSchema,
  type SystemHealthJob,
  type SystemHealthResult,
} from "@corporate-web/contracts";

import { env } from "../config/env.js";

import { createProducerConnection, createQueueEventsConnection } from "../config/redis.js";

async function main() {
  const producerConnection = createProducerConnection();

  const eventsConnection = createQueueEventsConnection();

  let queue: Queue<SystemHealthJob, SystemHealthResult, typeof SYSTEM_HEALTH_JOB_NAME> | undefined;

  let events: QueueEvents | undefined;

  try {
    queue = new Queue<SystemHealthJob, SystemHealthResult, typeof SYSTEM_HEALTH_JOB_NAME>(
      SYSTEM_QUEUE_NAME,
      {
        connection: producerConnection,
        prefix: env.QUEUE_PREFIX,
      },
    );

    events = new QueueEvents(SYSTEM_QUEUE_NAME, {
      connection: eventsConnection,
      prefix: env.QUEUE_PREFIX,
    });

    queue.on("error", (error) => {
      console.error("[SMOKE] Queue error:", error.message);
    });

    events.on("error", (error) => {
      console.error("[SMOKE] Queue events error:", error.message);
    });

    await Promise.all([queue.waitUntilReady(), events.waitUntilReady()]);

    const payload = systemHealthJobSchema.parse({
      schemaVersion: JOB_SCHEMA_VERSION,
      type: SYSTEM_HEALTH_JOB_NAME,
      correlationId: randomUUID(),
      createdAt: new Date().toISOString(),
      payload: {
        message: "Worker foundation smoke test",
      },
    });

    const job = await queue.add(SYSTEM_HEALTH_JOB_NAME, payload, {
      jobId: payload.correlationId,
      attempts: 3,
      backoff: {
        type: "exponential",
        delay: 1000,
      },
      removeOnComplete: {
        count: 100,
      },
      removeOnFail: {
        count: 100,
      },
    });

    const result = systemHealthResultSchema.parse(await job.waitUntilFinished(events, 15000));

    if (result.correlationId !== payload.correlationId) {
      throw new Error("Job correlation ID mismatch");
    }

    console.log("[WORKER_SMOKE] PASS:", result);
  } finally {
    try {
      await Promise.allSettled([events?.close(), queue?.close()]);
    } finally {
      producerConnection.disconnect();
      eventsConnection.disconnect();
    }
  }
}

const timeout = setTimeout(() => {
  console.error("[WORKER_SMOKE] FAIL: timeout");

  process.exit(1);
}, 25000);

void main()
  .catch((error: unknown) => {
    console.error("[WORKER_SMOKE] FAIL:", error);

    process.exitCode = 1;
  })
  .finally(() => {
    clearTimeout(timeout);
  });
