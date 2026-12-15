import { setTimeout as delay } from "node:timers/promises";
import { env } from "../config/env.js";
import { connectDatabase, disconnectDatabase } from "../lib/prisma.js";
import {
  createPublicationQueue,
  createPublicationWorker,
  dispatchScheduledRevisions,
} from "../modules/publishing/publication-queue.js";
import { DISPATCH_INTERVAL_MS } from "../modules/publishing/publication-job.js";

async function main() {
  const stop = new AbortController();
  const shutdown = () => stop.abort();
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  let queue: ReturnType<typeof createPublicationQueue> | undefined;
  let worker: ReturnType<typeof createPublicationWorker> | undefined;
  try {
    await connectDatabase();
    queue = createPublicationQueue(env.REDIS_URL);
    worker = createPublicationWorker(env.REDIS_URL);
    console.log("[PUBLICATION_WORKER] Started; transactional outbox enabled");
    while (!stop.signal.aborted) {
      try {
        const result = await dispatchScheduledRevisions(queue);
        if (result.failed)
          console.error(`[PUBLICATION_WORKER] Outbox dispatch failures: ${result.failed}`);
      } catch {
        console.error("[PUBLICATION_WORKER] Dispatch failed; will reconcile again");
      }
      try {
        await delay(DISPATCH_INTERVAL_MS, undefined, { signal: stop.signal });
      } catch (error) {
        if (!stop.signal.aborted) throw error;
      }
    }
  } finally {
    try {
      if (worker) await worker.close();
    } finally {
      try {
        if (queue) await queue.close();
      } finally {
        await disconnectDatabase();
      }
    }
    process.removeListener("SIGINT", shutdown);
    process.removeListener("SIGTERM", shutdown);
  }
}
void main().catch(() => {
  console.error("[PUBLICATION_WORKER] Fatal startup or shutdown error");
  process.exitCode = 1;
});
