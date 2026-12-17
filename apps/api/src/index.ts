import { auditCapture } from "./modules/audit/audit.module.js";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./lib/logger.js";

import { connectDatabase, disconnectDatabase } from "./lib/prisma.js";

const app = createApp();

try {
  await connectDatabase();

  logger.info("Database connection established");
} catch {
  logger.fatal("Database connection failed");

  try {
    await disconnectDatabase();
  } catch {
    logger.error("Database cleanup failed");
  }

  process.exit(1);
}

const server = app.listen(env.PORT, env.HOST, () => {
  logger.info(
    {
      host: env.HOST,
      port: env.PORT,
      environment: env.NODE_ENV,
    },
    "API server started",
  );
});

server.on("error", (error) => {
  logger.fatal(
    {
      errorName: error.name,
      errorMessage: error.message,
    },
    "API server error",
  );

  process.exit(1);
});

let shuttingDown = false;

function shutdown(signal: string) {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;

  logger.info({ signal }, "Graceful shutdown started");

  const timeout = setTimeout(() => {
    logger.error("Graceful shutdown timed out");

    server.closeAllConnections();

    process.exit(1);
  }, env.SHUTDOWN_TIMEOUT_MS);

  timeout.unref();

  server.close(async (error) => {
    if (error) {
      logger.error({ errorName: error.name }, "HTTP server shutdown failed");

      process.exit(1);
    }

    try {
      await auditCapture.drain();
      await disconnectDatabase();

      logger.info("Database connection closed");

      logger.info("API server stopped successfully");

      process.exit(0);
    } catch {
      logger.error("Database shutdown failed");

      process.exit(1);
    }
  });
}

process.on("SIGINT", () => {
  shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  shutdown("SIGTERM");
});

process.on("uncaughtException", (error) => {
  logger.fatal(
    {
      errorName: error.name,
    },
    "Uncaught exception",
  );

  process.exit(1);
});

process.on("unhandledRejection", (reason) => {
  logger.fatal(
    {
      reasonType: typeof reason,
    },
    "Unhandled promise rejection",
  );

  process.exit(1);
});
