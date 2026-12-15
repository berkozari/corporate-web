import { randomUUID } from "node:crypto";
import type { PublicationJob } from "@corporate-web/contracts";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { publicationDelay } from "./publication-job.js";
import {
  OUTBOX_LEASE_MS,
  OUTBOX_BATCH_SIZE,
  OUTBOX_RECHECK_MS,
  outboxAvailableAt,
  outboxRetryDelay,
} from "./publication-outbox-policy.js";

export async function createScheduleOutbox(
  tx: Prisma.TransactionClient,
  revisionId: string,
  revisionVersion: number,
  scheduledAt: Date,
  now: Date,
) {
  await tx.publicationOutbox.create({
    data: {
      revisionId,
      revisionVersion,
      scheduledAt,
      nextAttemptAt: outboxAvailableAt(scheduledAt, now),
    },
  });
}
export async function finishScheduleOutbox(
  tx: Prisma.TransactionClient,
  revisionId: string,
  revisionVersion: number,
  status: "CANCELLED" | "COMPLETED",
) {
  const result = await tx.publicationOutbox.updateMany({
    where: { revisionId, revisionVersion, status: { in: ["PENDING", "DISPATCHED"] } },
    data: { status, leaseToken: null, leaseUntil: null },
  });
  if (result.count !== 1) throw new Error("Current schedule outbox missing");
}

type Claim = {
  id: string;
  pageId: string;
  revisionId: string;
  revisionVersion: number;
  scheduledAt: Date;
  leaseToken: string;
  failureCount: number;
  now: Date;
};
// Claim and release DB locks before any Redis operation. Each claim batch has a fresh fencing token.
export async function claimPublicationOutbox(pageIds?: string[]): Promise<Claim[]> {
  if (pageIds?.length === 0) return [];
  const filter = pageIds
    ? Prisma.sql`AND r.page_id IN (${Prisma.join(pageIds.map((id) => Prisma.sql`${id}::uuid`))})`
    : Prisma.empty;
  const token = randomUUID();
  return prisma.$queryRaw<Claim[]>`
    WITH candidates AS (
      SELECT o.id, r.page_id FROM publication_outbox o
      JOIN page_revisions r ON r.id = o.revision_id
      WHERE o.status IN ('PENDING', 'DISPATCHED')
        AND o.execution_blocked_at IS NULL
        AND o.next_attempt_at <= clock_timestamp()
        AND (o.lease_until IS NULL OR o.lease_until <= clock_timestamp())
        AND r.state = 'SCHEDULED' AND NOT r.legacy_baseline
        AND r.lock_version = o.revision_version AND r.scheduled_at = o.scheduled_at
        ${filter}
      ORDER BY o.next_attempt_at, o.id LIMIT ${OUTBOX_BATCH_SIZE}
      FOR UPDATE OF o SKIP LOCKED
    )
    UPDATE publication_outbox o SET lease_token = ${token}::uuid,
      lease_until = clock_timestamp() + ${OUTBOX_LEASE_MS} * INTERVAL '1 millisecond',
      attempt_count = o.attempt_count + 1
    FROM candidates c WHERE o.id = c.id
    RETURNING o.id, c.page_id AS "pageId", o.revision_id AS "revisionId", o.revision_version AS "revisionVersion",
      o.scheduled_at AS "scheduledAt", o.lease_token AS "leaseToken", o.failure_count AS "failureCount", clock_timestamp() AS now`;
}
export async function acknowledgePublicationOutbox(
  claim: Claim,
  success: boolean,
): Promise<boolean> {
  const wait = success ? OUTBOX_RECHECK_MS : outboxRetryDelay(claim.failureCount + 1);
  // A stale dispatcher cannot overwrite a new lease, cancellation or completion.
  const affected = await prisma.$executeRaw`
    UPDATE publication_outbox SET status = CASE WHEN ${success} THEN 'DISPATCHED'::"PublicationOutboxStatus" ELSE 'PENDING'::"PublicationOutboxStatus" END,
      lease_token = NULL, lease_until = NULL,
      next_attempt_at = clock_timestamp() + ${wait} * INTERVAL '1 millisecond',
      failure_count = CASE WHEN ${success} THEN 0 ELSE failure_count + 1 END,
      last_error_code = CASE WHEN ${success} THEN NULL ELSE 'QUEUE_DISPATCH_FAILED' END,
      last_dispatched_at = CASE WHEN ${success} THEN clock_timestamp() ELSE last_dispatched_at END
    WHERE id = ${claim.id}::uuid AND lease_token = ${claim.leaseToken}::uuid
      AND lease_until > clock_timestamp() AND status IN ('PENDING', 'DISPATCHED')
      AND execution_blocked_at IS NULL`;
  return affected === 1;
}
export async function dispatchPublicationOutbox(
  enqueue: (job: PublicationJob, delay: number) => Promise<unknown>,
  pageIds?: string[],
) {
  const claims = await claimPublicationOutbox(pageIds);
  const results = await Promise.all(
    claims.map(async (claim) => {
      const job = {
        pageId: claim.pageId,
        revisionId: claim.revisionId,
        expectedVersion: claim.revisionVersion,
      };
      let success = true;
      try {
        await enqueue(job, publicationDelay(claim.scheduledAt, claim.now));
      } catch {
        success = false;
      }
      const acknowledged = await acknowledgePublicationOutbox(claim, success);
      return { success, acknowledged };
    }),
  );
  return {
    count: claims.length,
    dispatched: results.filter((r) => r.success && r.acknowledged).length,
    failed: results.filter((r) => !r.success).length,
  };
}
