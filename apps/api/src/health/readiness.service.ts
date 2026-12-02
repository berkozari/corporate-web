import { Redis } from "ioredis";

import { env } from "../config/env.js";
import { checkDatabaseConnection } from "../lib/prisma.js";

import { createDependencyProbe, type DependencyCheck } from "./dependency-probe.js";

export interface ReadinessDependencies {
  database: DependencyCheck;
  redis: DependencyCheck;
}

export interface ReadinessResult {
  ready: boolean;
  database: boolean;
  redis: boolean;
}

async function checkRedisConnection(): Promise<boolean> {
  const client = new Redis(env.REDIS_URL, {
    lazyConnect: true,
    enableOfflineQueue: false,
    enableReadyCheck: false,
    connectTimeout: 750,
    commandTimeout: 750,
    maxRetriesPerRequest: 0,
    retryStrategy: () => null,
  });

  try {
    await client.connect();

    return (await client.ping()) === "PONG";
  } catch {
    return false;
  } finally {
    client.disconnect();
  }
}

export function createReadinessService(dependencies: ReadinessDependencies, timeoutMs = 2000) {
  const checkDatabase = createDependencyProbe(dependencies.database, timeoutMs);

  const checkRedis = createDependencyProbe(dependencies.redis, timeoutMs);

  return async (): Promise<ReadinessResult> => {
    const [database, redis] = await Promise.all([checkDatabase(), checkRedis()]);

    return {
      ready: database && redis,
      database,
      redis,
    };
  };
}

export const checkReadiness = createReadinessService({
  database: checkDatabaseConnection,
  redis: checkRedisConnection,
});
