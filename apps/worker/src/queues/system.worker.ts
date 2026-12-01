import { Worker } from "bullmq";

import { SYSTEM_QUEUE_NAME, type SystemHealthResult } from "@corporate-web/contracts";

import { env } from "../config/env.js";

import { createWorkerConnection } from "../config/redis.js";

import { logger } from "../lib/logger.js";

import { processJob } from "../processors/registry.js";

export function createSystemWorker() {
  const connection = createWorkerConnection();

  const worker = new Worker<unknown, SystemHealthResult, string>(
    SYSTEM_QUEUE_NAME,

    async (job) => {
      return processJob(job.name, job.data);
    },

    {
      connection,
      prefix: env.QUEUE_PREFIX,
      concurrency: env.WORKER_CONCURRENCY,
      autorun: false,
    },
  );

  worker.on("ready", () => {
    logger.info({ queue: SYSTEM_QUEUE_NAME }, "Worker connection ready");
  });

  worker.on("completed", (job) => {
    logger.info(
      {
        jobId: job.id,
        jobName: job.name,
      },
      "Job completed",
    );
  });

  worker.on("failed", (job, error) => {
    logger.warn(
      {
        jobId: job?.id,
        jobName: job?.name,
        attemptsMade: job?.attemptsMade,
        errorName: error.name,
      },
      "Job failed",
    );
  });

  worker.on("error", (error) => {
    logger.error(
      {
        errorName: error.name,
      },
      "Worker connection or runtime error",
    );
  });

  worker.on("stalled", (jobId) => {
    logger.warn({ jobId }, "Job stalled");
  });

  return {
    worker,

    async close(): Promise<void> {
      try {
        await worker.close();
      } finally {
        connection.disconnect();
      }
    },
  };
}
