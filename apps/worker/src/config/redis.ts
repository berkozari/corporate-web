import { Redis } from "ioredis";

import { env } from "./env.js";
import { logger } from "../lib/logger.js";

const baseConnection = {
  host: env.REDIS_HOST,
  port: env.REDIS_PORT,
  db: env.REDIS_DB,

  ...(env.REDIS_PASSWORD ? { password: env.REDIS_PASSWORD } : {}),

  connectTimeout: 5000,
};

function registerErrorHandler(client: Redis, connectionName: string): Redis {
  client.on("error", (error: Error) => {
    logger.error(
      {
        connection: connectionName,
        errorName: error.name,
      },
      "Redis connection error",
    );
  });

  return client;
}

export function createWorkerConnection(): Redis {
  return registerErrorHandler(
    new Redis({
      ...baseConnection,
      maxRetriesPerRequest: null,
    }),
    "worker",
  );
}

export function createProducerConnection(): Redis {
  return registerErrorHandler(
    new Redis({
      ...baseConnection,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    }),
    "producer",
  );
}

export function createQueueEventsConnection(): Redis {
  return registerErrorHandler(
    new Redis({
      ...baseConnection,
      maxRetriesPerRequest: null,
    }),
    "queue-events",
  );
}
