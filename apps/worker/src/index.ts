import { env } from "./config/env.js";
import { logger } from "./lib/logger.js";

import { createSystemWorker } from "./queues/system.worker.js";

const runtime = createSystemWorker();

const { worker } = runtime;

let shuttingDown = false;

async function shutdown(signal: string) {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;

  logger.info({ signal }, "Worker shutdown started");

  const timeout = setTimeout(() => {
    logger.error("Worker shutdown timed out");

    process.exit(1);
  }, env.SHUTDOWN_TIMEOUT_MS);

  timeout.unref();

  try {
    await runtime.close();

    logger.info("Worker stopped successfully");

    process.exitCode = 0;
  } catch (error) {
    logger.error(
      {
        errorName: error instanceof Error ? error.name : "UnknownError",
      },
      "Worker shutdown failed",
    );

    process.exitCode = 1;
  } finally {
    clearTimeout(timeout);
  }
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

async function start() {
  logger.info(
    {
      concurrency: env.WORKER_CONCURRENCY,
    },
    "Worker starting",
  );

  await worker.run();
}

void start().catch((error: unknown) => {
  if (shuttingDown) {
    return;
  }

  logger.fatal(
    {
      errorName: error instanceof Error ? error.name : "UnknownError",
    },
    "Worker startup or execution failed",
  );

  void shutdown("WORKER_FAILURE").finally(() => {
    process.exitCode = 1;
  });
});
