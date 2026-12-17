import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Redis } from "ioredis";
import { monitoringQueueSchema, type MonitoringQueue } from "@corporate-web/contracts";
import { z } from "zod";

const ttlMs = 5000;
const leaseMs = 6000;
const schema = z.array(monitoringQueueSchema).length(4);
const publishScript = `
if redis.call('GET', KEYS[2]) ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[3])
redis.call('DEL', KEYS[2])
return 1`;
const releaseScript = `
if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0`;

export interface QueueObservationStore {
  read(): Promise<string | null>;
  acquire(token: string): Promise<boolean>;
  publish(token: string, value: string): Promise<void>;
  release(token: string): Promise<void>;
}
export function createQueueCacheClient(redisUrl: string) {
  const client = new Redis(redisUrl, {
    lazyConnect: true,
    enableOfflineQueue: false,
    enableReadyCheck: false,
    connectTimeout: 750,
    commandTimeout: 750,
    maxRetriesPerRequest: 0,
    retryStrategy: () => null,
  });
  client.on("error", () => {
    /* optional cache failures never expose connection details */
  });
  return client;
}
export function createQueueObservationStore(client: Redis, key: string): QueueObservationStore {
  const lock = `${key}:lease`;
  return {
    read: () => client.get(key),
    async acquire(token) {
      return (await client.set(lock, token, "PX", leaseMs, "NX")) === "OK";
    },
    async publish(token, value) {
      await client.eval(publishScript, 2, key, lock, token, value, ttlMs);
    },
    async release(token) {
      await client.eval(releaseScript, 1, lock, token);
    },
  };
}
function decode(raw: string | null, unavailable: MonitoringQueue[]): MonitoringQueue[] | null {
  if (raw === null || raw.length > 8192) return null;
  try {
    const parsed = schema.safeParse(JSON.parse(raw));
    if (
      !parsed.success ||
      !parsed.data.every(
        (q, i) => q.name === unavailable[i]?.name && q.counts !== null && q.workers !== null,
      )
    )
      return null;
    return parsed.data;
  } catch {
    return null;
  }
}
// Cache ONLY queue observations. Never use this for access, legal, or publication decisions.
export async function readSharedQueueObservations(
  store: QueueObservationStore,
  load: () => Promise<MonitoringQueue[]>,
  unavailable: MonitoringQueue[],
  wait: (ms: number) => Promise<unknown> = delay,
): Promise<MonitoringQueue[]> {
  const token = randomUUID();
  try {
    const hit = decode(await store.read(), unavailable);
    if (hit) return hit;
    if (!(await store.acquire(token))) {
      // Do not start another queue scan while a cooperating instance owns the lease.
      for (let i = 0; i < 10; i++) {
        await wait(100);
        const next = decode(await store.read(), unavailable);
        if (next) return next;
      }
      return unavailable;
    }
  } catch {
    // Redis cache is optional; existing bounded local probes remain authoritative.
    return load();
  }
  try {
    // Another owner may have filled the cache between the initial read and acquisition.
    const hit = decode(await store.read().catch(() => null), unavailable);
    if (hit) return hit;
    const value = await load();
    const raw = JSON.stringify(value);
    if (decode(raw, unavailable)) await store.publish(token, raw).catch(() => undefined);
    return value;
  } finally {
    await store.release(token).catch(() => undefined);
  }
}
export async function cachedQueueObservations(
  redisUrl: string,
  key: string,
  load: () => Promise<MonitoringQueue[]>,
  unavailable: MonitoringQueue[],
) {
  const client = createQueueCacheClient(redisUrl);
  try {
    try {
      await client.connect();
    } catch {
      return load();
    }
    return await readSharedQueueObservations(
      createQueueObservationStore(client, key),
      load,
      unavailable,
    );
  } finally {
    client.disconnect();
  }
}
