import { runPublicationAttempt, recordQueueExecutionExhaustion } from "./publication-execution.js";
import { MAX_EXECUTION_ATTEMPTS } from "./publication-execution-policy.js";
import { Queue, Worker, UnrecoverableError } from "bullmq";
import { publicationJobSchema, type PublicationJob } from "@corporate-web/contracts";
import { prisma } from "../../lib/prisma.js";
import { redisConnection } from "../media/media-job.js";
import { RevisionService } from "./revision.service.js";
import { PUBLICATION_JOB, PUBLICATION_QUEUE, publicationJobId } from "./publication-job.js";
import { dispatchPublicationOutbox } from "./publication-outbox.js";

type Outcome = "published" | "stale" | "not-due";
export function createPublicationQueue(redisUrl: string, name = PUBLICATION_QUEUE) {
  const queue = new Queue<PublicationJob, Outcome, typeof PUBLICATION_JOB>(name, {
    connection: redisConnection(redisUrl, false),
    defaultJobOptions: {
      attempts: MAX_EXECUTION_ATTEMPTS,
      backoff: { type: "exponential", delay: 5000 },
      removeOnComplete: true,
      // Preserve failed jobs, including their generation, for later recovery.
      removeOnFail: false,
    },
  });
  queue.on("error", () => console.error("[PUBLICATION_QUEUE] Connection error"));
  return queue;
}
export function createPublicationWorker(redisUrl: string, name = PUBLICATION_QUEUE) {
  const service = new RevisionService(prisma);
  const worker = new Worker<PublicationJob, Outcome, typeof PUBLICATION_JOB>(
    name,
    async (job) => {
      const parsed = publicationJobSchema.safeParse(job.data);
      if (
        !parsed.success ||
        job.name !== PUBLICATION_JOB ||
        job.id !== publicationJobId(parsed.data)
      ) {
        throw new UnrecoverableError("Invalid publication job");
      }
      let result: Outcome;
      try {
        result = await runPublicationAttempt(parsed.data, (data, attempt) =>
          service.executeScheduled(data, attempt),
        );
      } catch (error) {
        // Never leak raw exception messages or stack traces into Redis.
        if (error instanceof UnrecoverableError)
          throw new UnrecoverableError("Publication execution blocked");
        throw new Error("Scheduled publication attempt failed");
      }
      if (result === "not-due") throw new Error("Publication is not due yet");
      return result;
    },
    {
      connection: redisConnection(redisUrl, true),
      concurrency: 1,
      lockDuration: 60000,
      maxStalledCount: 1,
    },
  );
  worker.on("error", () => console.error("[PUBLICATION_WORKER] Connection or worker error"));
  worker.on("failed", (job) =>
    console.error(`[PUBLICATION_WORKER] Job failed: ${job?.id ?? "unknown"}`),
  );
  return worker;
}

// Dispatch only committed outbox generations. Redis delivery is at least once.
export async function dispatchScheduledRevisions(
  queue: ReturnType<typeof createPublicationQueue>,
  pageIds?: string[],
) {
  return dispatchPublicationOutbox(async (data, delay) => {
    const jobId = publicationJobId(data);
    const existing = await queue.getJob(jobId);
    if (existing && (await existing.getState()) === "failed") {
      await recordQueueExecutionExhaustion(data);
      return existing;
    }
    return queue.add(PUBLICATION_JOB, data, { jobId, delay });
  }, pageIds);
}
