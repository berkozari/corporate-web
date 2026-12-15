import type { PublicationJob } from "@corporate-web/contracts";
import { UnrecoverableError } from "bullmq";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import {
  classifyPublicationFailure,
  MAX_EXECUTION_ATTEMPTS,
  shouldBlockExecution,
  type ExecutionFailure,
} from "./publication-execution-policy.js";

const transaction = { isolationLevel: "ReadCommitted", maxWait: 5000, timeout: 15000 } as const;
export type PublicationOutcome = "published" | "stale" | "not-due";
async function current(tx: Prisma.TransactionClient, job: PublicationJob) {
  const pages = await tx.$queryRaw<
    Array<{ id: string }>
  >`SELECT id FROM pages WHERE id = ${job.pageId}::uuid FOR UPDATE`;
  if (!pages.length) return null;
  const revision = await tx.pageRevision.findUnique({
    where: { id: job.revisionId },
    select: {
      pageId: true,
      state: true,
      legacyBaseline: true,
      lockVersion: true,
      scheduledAt: true,
    },
  });
  if (
    !revision ||
    revision.pageId !== job.pageId ||
    revision.state !== "SCHEDULED" ||
    revision.legacyBaseline ||
    revision.lockVersion !== job.expectedVersion ||
    !revision.scheduledAt
  )
    return null;
  const outbox = await tx.publicationOutbox.findUniqueOrThrow({
    where: {
      revisionId_revisionVersion: {
        revisionId: job.revisionId,
        revisionVersion: job.expectedVersion,
      },
    },
  });
  if (outbox.status !== "PENDING" && outbox.status !== "DISPATCHED") return null;
  if (outbox.scheduledAt.getTime() !== revision.scheduledAt.getTime())
    throw new Error("Schedule outbox mismatch");
  return outbox;
}
async function now(tx: Prisma.TransactionClient): Promise<Date> {
  const [clock] = await tx.$queryRaw<Array<{ now: Date }>>`SELECT clock_timestamp() AS now`;
  if (!clock) throw new Error("Database clock unavailable");
  return clock.now;
}
async function fail(
  tx: Prisma.TransactionClient,
  id: string,
  failure: ExecutionFailure,
  blocked: boolean,
) {
  await tx.publicationOutbox.update({
    where: { id },
    data: {
      executionErrorCode: failure.code,
      executionFailureKind: failure.kind,
      ...(blocked ? { executionBlockedAt: await now(tx), leaseToken: null, leaseUntil: null } : {}),
    },
  });
}
// A committed attempt reservation survives a worker crash or lost Redis job.
// The Page lock is released before the publication transaction starts.
export async function reservePublicationAttempt(
  job: PublicationJob,
): Promise<number | "stale" | "not-due"> {
  return prisma.$transaction(async (tx): Promise<number | "stale" | "not-due"> => {
    const row = await current(tx, job);
    if (!row || row.executionBlockedAt) return "stale";
    const clock = await now(tx);
    if (row.scheduledAt > clock) return "not-due";
    if (row.executionAttemptCount >= MAX_EXECUTION_ATTEMPTS) {
      await fail(tx, row.id, { kind: "TRANSIENT", code: "EXECUTION_BUDGET_EXHAUSTED" }, true);
      return "stale";
    }
    const updated = await tx.publicationOutbox.update({
      where: { id: row.id },
      data: {
        executionAttemptCount: { increment: 1 },
        executionLastAttemptAt: clock,
      },
    });
    return updated.executionAttemptCount;
  }, transaction);
}
export async function recordPublicationFailure(
  job: PublicationJob,
  attempt: number,
  failure: ExecutionFailure,
): Promise<"stale" | "retry" | "blocked"> {
  return prisma.$transaction(async (tx): Promise<"stale" | "retry" | "blocked"> => {
    const row = await current(tx, job);
    if (!row || row.executionBlockedAt || row.executionAttemptCount !== attempt) return "stale";
    const blocked = shouldBlockExecution(failure, attempt);
    await fail(tx, row.id, failure, blocked);
    return blocked ? "blocked" : "retry";
  }, transaction);
}
// Reconcile terminal queue failures too (e.g. exhausted stalled jobs, or DB failure
// while recording the last attempt). Never mutate another schedule generation.
export async function recordQueueExecutionExhaustion(job: PublicationJob): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const row = await current(tx, job);
    if (!row || row.executionBlockedAt) return;
    await fail(tx, row.id, { kind: "TRANSIENT", code: "QUEUE_EXECUTION_EXHAUSTED" }, true);
  }, transaction);
}
export async function runPublicationAttempt(
  job: PublicationJob,
  execute: (job: PublicationJob, attempt: number) => Promise<PublicationOutcome>,
): Promise<PublicationOutcome> {
  const attempt = await reservePublicationAttempt(job);
  if (typeof attempt !== "number") return attempt;
  try {
    return await execute(job, attempt);
  } catch (error) {
    const result = await recordPublicationFailure(job, attempt, classifyPublicationFailure(error));
    if (result === "stale") return "stale";
    if (result === "blocked") throw new UnrecoverableError("Publication execution blocked");
    throw new Error("Publication execution retry required");
  }
}
