import { reconcileMediaDeletions } from "../modules/media/media-deletion.js";
import { env } from "../config/env.js";
import { parseStorageConfig } from "../config/storage.schema.js";
import { connectDatabase, disconnectDatabase } from "../lib/prisma.js";
import { createS3Storage } from "../lib/storage/s3-storage.js";
import {
  createMediaQueue,
  createMediaWorker,
  dispatchMedia,
} from "../modules/media/media-queue.js";
import { DISPATCH_INTERVAL_MS } from "../modules/media/media-job.js";

async function main(): Promise<void> {
  const storage = createS3Storage(parseStorageConfig());
  const queue = createMediaQueue(env.REDIS_URL);
  let worker: ReturnType<typeof createMediaWorker> | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let inFlight: Promise<void> | undefined;
  let stopping = false;
  async function close() {
    if (stopping) return;
    stopping = true;
    if (timer) clearInterval(timer);
    try {
      await worker?.close();
    } finally {
      try {
        await inFlight;
        await queue.close();
      } finally {
        storage.close();
        await disconnectDatabase();
      }
    }
  }
  try {
    await connectDatabase();
    await storage.checkBucket();
    worker = createMediaWorker(env.REDIS_URL, storage);
    const tick = () => {
      if (stopping || inFlight) return;
      inFlight = dispatchMedia(queue)
        .then(() => undefined)
        .catch(() => {
          console.error("[MEDIA_DISPATCH] Failed; will retry");
        })
        .then(() => reconcileMediaDeletions(storage))
        .catch(() => {
          console.error("[MEDIA_DELETE] Reconciliation failed; will retry");
        })
        .finally(() => {
          inFlight = undefined;
        });
    };
    const stop = () => {
      void close().catch(() => {
        console.error("[MEDIA_WORKER] Shutdown failed");
        process.exitCode = 1;
      });
    };
    process.once("SIGTERM", stop);
    process.once("SIGINT", stop);
    timer = setInterval(tick, DISPATCH_INTERVAL_MS);
    tick();
    console.log("[MEDIA_WORKER] Started; concurrency=1");
  } catch (error) {
    await close();
    throw error;
  }
}
void main().catch(() => {
  console.error("[MEDIA_WORKER] Startup failed");
  process.exitCode = 1;
});
