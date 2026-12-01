import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./lib/logger.js";

const app = createApp();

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

  server.close((error) => {
    clearTimeout(timeout);

    if (error) {
      logger.error(
        {
          errorMessage: error.message,
        },
        "API shutdown failed",
      );

      process.exit(1);
    }

    logger.info("API server stopped successfully");

    process.exitCode = 0;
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
