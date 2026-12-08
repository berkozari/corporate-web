import { Queue, Worker, UnrecoverableError } from "bullmq";
import { prisma } from "../../lib/prisma.js";
import type { ObjectStorage } from "../../lib/storage/s3-storage.js";
import { processQueuedImage } from "./image-processing.service.js";
import { dispatchWhere, expireExhausted } from "./media-processing-lease.js";
import {
  DISPATCH_BATCH_SIZE,
  MEDIA_JOB_NAME,
  MEDIA_QUEUE_NAME,
  mediaJobId,
  mediaJobSchema,
  redisConnection,
  type MediaJob,
} from "./media-job.js";

type Storage = Pick<ObjectStorage, "get" | "put" | "delete">;
export function createMediaQueue(redisUrl: string, name = MEDIA_QUEUE_NAME) {
  const queue = new Queue<MediaJob, string, typeof MEDIA_JOB_NAME>(name, {
    connection: redisConnection(redisUrl, false),
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: true,
      removeOnFail: true,
    },
  });
  queue.on("error", () => console.error("[MEDIA_QUEUE] Connection error"));
  return queue;
}
export function createMediaWorker(redisUrl: string, storage: Storage, name = MEDIA_QUEUE_NAME) {
  const worker = new Worker<MediaJob, string, typeof MEDIA_JOB_NAME>(
    name,
    async (job) => {
      const parsed = mediaJobSchema.safeParse(job.data);
      if (!parsed.success || job.name !== MEDIA_JOB_NAME || job.id !== mediaJobId(parsed.data))
        throw new UnrecoverableError("Invalid media job");
      try {
        return await processQueuedImage(parsed.data.assetId, parsed.data.generation, storage);
      } catch {
        throw new Error("Media processing infrastructure error");
      }
    },
    {
      connection: redisConnection(redisUrl, true),
      concurrency: 1,
      lockDuration: 60_000,
      maxStalledCount: 1,
    },
  );
  worker.on("error", () => console.error("[MEDIA_WORKER] Connection or worker error"));
  worker.on("failed", () =>
    console.error("[MEDIA_WORKER] Job failed; database reconciliation remains enabled"),
  );
  return worker;
}
export async function dispatchMedia(
  queue: ReturnType<typeof createMediaQueue>,
  ids?: string[],
): Promise<number> {
  const now = new Date();
  await expireExhausted(now, ids);
  const assets = await prisma.mediaAsset.findMany({
    where: { ...dispatchWhere(now), ...(ids ? { id: { in: ids } } : {}) },
    orderBy: [{ processingAvailableAt: "asc" }, { id: "asc" }],
    take: DISPATCH_BATCH_SIZE,
    select: { id: true, processingAttempts: true },
  });
  // Atomic claim in PostgreSQL protects against duplicates even after job removal.
  if (assets.length)
    await queue.addBulk(
      assets.map((asset) => {
        const data: MediaJob = { assetId: asset.id, generation: asset.processingAttempts };
        return { name: MEDIA_JOB_NAME, data, opts: { jobId: mediaJobId(data) } };
      }),
    );
  return assets.length;
}
