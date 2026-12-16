import { Queue, Worker, UnrecoverableError } from "bullmq";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { redisConnection } from "../media/media-job.js";
import type { EmailDelivery } from "./email-delivery.js";
import { deliverEmailJob, dueEmailJobs, expireEmailLeases } from "./email-outbox.js";
import {
  EMAIL_JOB,
  EMAIL_QUEUE,
  emailJobId,
  emailJobSchema,
  type EmailJob,
  type EmailOutboxPolicy,
} from "./email-outbox-policy.js";

export function createEmailQueue(redisUrl: string, name = EMAIL_QUEUE) {
  const queue = new Queue<EmailJob, void, typeof EMAIL_JOB>(name, {
    connection: redisConnection(redisUrl, false),
    defaultJobOptions: { attempts: 1, removeOnComplete: true, removeOnFail: true },
  });
  queue.on("error", () => console.error("[EMAIL_QUEUE] Connection error"));
  return queue;
}
export function createEmailWorker(
  redisUrl: string,
  db: PrismaClient,
  sender: Pick<EmailDelivery, "send">,
  policy: EmailOutboxPolicy,
  name = EMAIL_QUEUE,
) {
  const worker = new Worker<EmailJob, void, typeof EMAIL_JOB>(
    name,
    async (job) => {
      const parsed = emailJobSchema.safeParse(job.data);
      if (!parsed.success || job.name !== EMAIL_JOB || job.id !== emailJobId(parsed.data))
        throw new UnrecoverableError("Invalid email job");
      try {
        await deliverEmailJob(db, parsed.data, sender, policy);
      } catch {
        throw new Error("Email outbox execution failed");
      }
    },
    {
      connection: redisConnection(redisUrl, true),
      concurrency: 2,
      lockDuration: 60_000,
      maxStalledCount: 1,
    },
  );
  worker.on("error", () => console.error("[EMAIL_WORKER] Connection or worker error"));
  worker.on("failed", () =>
    console.error("[EMAIL_WORKER] Job failed; database reconciliation required"),
  );
  return worker;
}
export async function dispatchDueEmails(
  db: PrismaClient,
  queue: ReturnType<typeof createEmailQueue>,
  ids?: string[],
) {
  const uncertain = await expireEmailLeases(db, ids);
  const jobs = await dueEmailJobs(db, ids);
  // No dispatched flag: a Redis loss cannot strand a committed PENDING notification.
  // BullMQ deduplicates a generation; PostgreSQL is authoritative even after job removal.
  for (const job of jobs) await queue.add(EMAIL_JOB, job, { jobId: emailJobId(job) });
  return { count: jobs.length, uncertain };
}
