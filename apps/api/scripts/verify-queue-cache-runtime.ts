import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import type { MonitoringQueue } from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import {
  createQueueCacheClient,
  createQueueObservationStore,
  readSharedQueueObservations,
} from "../src/modules/monitoring/queue-observation-cache.js";
const url = new URL(env.REDIS_URL);
assert.ok(["development", "test"].includes(env.NODE_ENV));
assert.equal(url.protocol, "redis:");
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
assert.equal(url.port, "6382");
assert.ok(!url.search && !url.hash);
const key = `corporate-web:monitoring:queue-smoke:${randomUUID()}`;
const a = createQueueCacheClient(env.REDIS_URL);
const b = createQueueCacheClient(env.REDIS_URL);
const unavailable: MonitoringQueue[] = (["system", "media", "publication", "email"] as const).map(
  (name) => ({ name, counts: null, workers: null }),
);
const value: MonitoringQueue[] = unavailable.map((q) => ({
  ...q,
  workers: 1,
  counts: {
    waiting: 0,
    active: 0,
    delayed: 0,
    failed: 0,
    completed: 0,
    prioritized: 0,
    waitingChildren: 0,
  },
}));
let loads = 0;
const load = async () => {
  loads++;
  await delay(150);
  return value;
};
try {
  await Promise.all([a.connect(), b.connect()]);
  const storeA = createQueueObservationStore(a, key);
  const storeB = createQueueObservationStore(b, key);
  const results = await Promise.all([
    readSharedQueueObservations(storeA, load, unavailable),
    readSharedQueueObservations(storeB, load, unavailable),
  ]);
  assert.deepEqual(results, [value, value]);
  assert.equal(loads, 1);
  const ttl = await a.pttl(key);
  assert.ok(ttl > 0 && ttl <= 5000);
  // Foreign tokens cannot publish or release a live lease.
  assert.equal(await storeA.acquire("owner-a"), true);
  await storeB.publish("other", JSON.stringify(unavailable));
  await storeB.release("other");
  assert.equal(await a.get(`${key}:lease`), "owner-a");
  assert.equal(await a.get(key), JSON.stringify(value));
  await storeA.release("owner-a");
  assert.equal(await a.get(`${key}:lease`), null);
  console.log("[QUEUE_CACHE] PASS: cross-client coalescing, bounded TTL, lease ownership");
} finally {
  // Only unique synthetic test keys. TTL is the fallback if Redis disconnects.
  if (a.status === "ready") await a.del(key, `${key}:lease`).catch(() => undefined);
  a.disconnect();
  b.disconnect();
}
