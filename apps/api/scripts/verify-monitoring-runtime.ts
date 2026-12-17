import assert from "node:assert/strict";
import { monitoringSnapshotSchema } from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { assertLocalAnalyticsRetention } from "../src/modules/retention/analytics-retention-policy.js";

assertLocalAnalyticsRetention(env.DATABASE_URL, env.NODE_ENV);
const redis = new URL(env.REDIS_URL);
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(redis.hostname));
assert.equal(redis.protocol, "redis:");
assert.equal(redis.port, "6382");
assert.ok(!redis.search && !redis.hash);
const { prisma } = await import("../src/lib/prisma.js");
const { getMonitoringSnapshot } = await import("../src/modules/monitoring/monitoring.service.js");
try {
  const snapshot = monitoringSnapshotSchema.parse(await getMonitoringSnapshot());
  assert.equal(snapshot.database, true);
  assert.equal(snapshot.redis, true);
  assert.deepEqual(
    snapshot.queues.map((queue) => queue.name),
    ["system", "media", "publication", "email"],
  );
  for (const queue of snapshot.queues) {
    assert.notEqual(queue.counts, null, `Unavailable queue counts: ${queue.name}`);
    assert.notEqual(queue.workers, null, `Unavailable worker discovery: ${queue.name}`);
  }
  assert.notEqual(snapshot.retainedFailures, null);
  console.log(
    "[MONITORING_RUNTIME] PASS: real PostgreSQL, Redis, four queue counters, worker discovery and retained failures",
  );
} finally {
  await prisma.$disconnect();
}
