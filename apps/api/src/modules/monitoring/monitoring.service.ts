import { createHash } from "node:crypto";
import { Queue } from "bullmq";
import {
  SYSTEM_QUEUE_NAME,
  type MonitoringQueue,
  type MonitoringSnapshot,
} from "@corporate-web/contracts";
import { env } from "../../config/env.js";
import { checkReadiness } from "../../health/readiness.service.js";
import { prisma } from "../../lib/prisma.js";
import { MEDIA_QUEUE_NAME, redisConnection } from "../media/media-job.js";
import { PUBLICATION_QUEUE } from "../publishing/publication-job.js";
import { EMAIL_QUEUE } from "../email/email-outbox-policy.js";
import { processMetrics } from "./process-metrics.js";
import { cachedQueueObservations } from "./queue-observation-cache.js";

// A timed-out underlying operation remains single-flight until it settles.
// A stalled dependency cannot spawn an unbounded number of new probes.
export function boundedProbe<T>(probe: () => Promise<T>, fallback: T, timeoutMs = 3000) {
  let active: Promise<T> | undefined;
  return async (): Promise<T> => {
    const pending =
      active ??
      (active = Promise.resolve()
        .then(probe)
        .catch(() => fallback)
        .finally(() => {
          active = undefined;
        }));
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        pending,
        new Promise<T>((resolve) => {
          timer = setTimeout(() => resolve(fallback), timeoutMs);
        }),
      ]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  };
}
const definitions = [
  { name: "system", queue: SYSTEM_QUEUE_NAME, prefix: env.MONITORING_SYSTEM_QUEUE_PREFIX },
  { name: "media", queue: MEDIA_QUEUE_NAME, prefix: "bull" },
  { name: "publication", queue: PUBLICATION_QUEUE, prefix: "bull" },
  { name: "email", queue: EMAIL_QUEUE, prefix: "bull" },
] as const;
function unavailable(name: MonitoringQueue["name"]): MonitoringQueue {
  return { name, counts: null, workers: null };
}
async function inspectQueue(def: (typeof definitions)[number]): Promise<MonitoringQueue> {
  const queue = new Queue(def.queue, {
    prefix: def.prefix,
    skipMetasUpdate: true,
    connection: {
      ...redisConnection(env.REDIS_URL, false),
      connectTimeout: 1000,
      commandTimeout: 1000,
      maxRetriesPerRequest: 0,
      retryStrategy: () => null,
    },
  });
  queue.on("error", () => {
    /* reported as unavailable, never expose connection details */
  });
  try {
    const [countsResult, workersResult] = await Promise.allSettled([
      queue.getJobCounts(
        "waiting",
        "active",
        "delayed",
        "failed",
        "completed",
        "prioritized",
        "waiting-children",
      ),
      queue.getWorkers(),
    ]);
    const c = countsResult.status === "fulfilled" ? countsResult.value : null;
    const keys = [
      "waiting",
      "active",
      "delayed",
      "failed",
      "completed",
      "prioritized",
      "waiting-children",
    ] as const;
    const valid = c && keys.every((k) => Number.isSafeInteger(c[k]) && (c[k] ?? -1) >= 0);
    return {
      name: def.name,
      counts:
        c && valid
          ? {
              waiting: c.waiting ?? 0,
              active: c.active ?? 0,
              delayed: c.delayed ?? 0,
              failed: c.failed ?? 0,
              completed: c.completed ?? 0,
              prioritized: c.prioritized ?? 0,
              waitingChildren: c["waiting-children"] ?? 0,
            }
          : null,
      workers: workersResult.status === "fulfilled" ? workersResult.value.length : null,
    };
  } finally {
    await queue.disconnect().catch(() => undefined);
  }
}
const queueProbes = definitions.map((def) =>
  boundedProbe(() => inspectQueue(def), unavailable(def.name)),
);
const queueCacheKey = `corporate-web:monitoring:queues:v1:${createHash("sha256").update(JSON.stringify(definitions)).digest("hex")}`;
const readQueues = () => Promise.all(queueProbes.map((probe) => probe()));
const failures = boundedProbe<MonitoringSnapshot["retainedFailures"]>(async () => {
  const [mediaFailed, emailFailed, emailUncertain, publicationBlocked] = await prisma.$transaction([
    prisma.mediaAsset.count({ where: { status: "FAILED" } }),
    prisma.emailOutbox.count({ where: { status: "FAILED" } }),
    prisma.emailOutbox.count({ where: { status: "UNCERTAIN" } }),
    prisma.publicationOutbox.count({
      where: { executionBlockedAt: { not: null }, status: { in: ["PENDING", "DISPATCHED"] } },
    }),
  ]);
  return { mediaFailed, emailFailed, emailUncertain, publicationBlocked };
}, null);
export function createSnapshotCache(
  load: () => Promise<MonitoringSnapshot>,
  ttlMs = 10_000,
  now = Date.now,
) {
  let cached: MonitoringSnapshot | undefined,
    expires = 0,
    pending: Promise<MonitoringSnapshot> | undefined;
  return async (): Promise<MonitoringSnapshot> => {
    if (cached && now() < expires) return cached;
    return (
      pending ??
      (pending = Promise.resolve()
        .then(load)
        .then((value) => {
          cached = value;
          expires = now() + ttlMs;
          return value;
        })
        .finally(() => {
          pending = undefined;
        }))
    );
  };
}
export const getMonitoringSnapshot = createSnapshotCache(async () => {
  const health = await checkReadiness();
  const [queues, retainedFailures] = await Promise.all([
    health.redis
      ? cachedQueueObservations(
          env.REDIS_URL,
          queueCacheKey,
          readQueues,
          definitions.map((def) => unavailable(def.name)),
        )
      : Promise.resolve(definitions.map((def) => unavailable(def.name))),
    health.database ? failures() : Promise.resolve(null),
  ]);
  return {
    sampledAt: new Date().toISOString(),
    api: processMetrics.snapshot(),
    database: health.database,
    redis: health.redis,
    queues,
    retainedFailures,
  };
});
