import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { EmailDeliveryError } from "./email-delivery.js";
import { emailNotificationSchema, type EmailNotification } from "./email-templates.js";
import {
  EMAIL_LEASE_MS,
  EMAIL_MAX_ATTEMPTS,
  emailRetryDelay,
  notificationKinds,
  type EmailJob,
  type EmailOutboxPolicy,
} from "./email-outbox-policy.js";

type Owner =
  { contactId: string; applicationId?: never } | { applicationId: string; contactId?: never };
export async function createEmailOutbox(
  tx: Prisma.TransactionClient,
  owner: Owner,
  locale: "en" | "tr",
  policy: EmailOutboxPolicy,
): Promise<void> {
  const kinds = notificationKinds(owner.contactId ? "contact" : "application", policy);
  if (kinds.length === 0) return;
  await tx.emailOutbox.createMany({ data: kinds.map((kind) => ({ ...owner, locale, kind })) });
}

type Sender = { send(input: EmailNotification): Promise<{ messageId: string }> };
const scope = (ids?: string[]) => (ids ? { id: { in: ids } } : {});
export async function expireEmailLeases(db: PrismaClient, ids?: string[]): Promise<number> {
  const result = await db.emailOutbox.updateMany({
    where: { ...scope(ids), status: "PROCESSING", leaseUntil: { lte: new Date() } },
    data: { status: "UNCERTAIN", leaseUntil: null, lastErrorCode: "EMAIL_LEASE_EXPIRED" },
  });
  return result.count;
}
export async function dueEmailJobs(db: PrismaClient, ids?: string[]): Promise<EmailJob[]> {
  return db.emailOutbox.findMany({
    where: { ...scope(ids), status: "PENDING", nextAttemptAt: { lte: new Date() } },
    select: { id: true, generation: true },
    orderBy: [{ nextAttemptAt: "asc" }, { id: "asc" }],
    take: 25,
  });
}

// One atomic DB claim per generation. No DB transaction remains open during SMTP.
export async function deliverEmailJob(
  db: PrismaClient,
  job: EmailJob,
  sender: Sender,
  policy: EmailOutboxPolicy,
): Promise<void> {
  if (!policy.enabled) return;
  const now = new Date();
  const acquired = await db.emailOutbox.updateMany({
    where: {
      id: job.id,
      generation: job.generation,
      status: "PENDING",
      nextAttemptAt: { lte: now },
      attemptCount: { lt: EMAIL_MAX_ATTEMPTS },
    },
    data: {
      status: "PROCESSING",
      generation: { increment: 1 },
      attemptCount: { increment: 1 },
      leaseUntil: new Date(now.getTime() + EMAIL_LEASE_MS),
      lastErrorCode: null,
    },
  });
  if (acquired.count !== 1) return;
  const guard = { id: job.id, generation: job.generation + 1, status: "PROCESSING" as const };
  const row = await db.emailOutbox.findFirst({
    where: guard,
    select: {
      id: true,
      kind: true,
      locale: true,
      attemptCount: true,
      contact: { select: { email: true, locale: true } },
      application: { select: { email: true, locale: true } },
    },
  });
  if (!row) return;
  const finish = async (data: Prisma.EmailOutboxUpdateManyMutationInput) => {
    await db.emailOutbox.updateMany({ where: guard, data: { ...data, leaseUntil: null } });
  };
  const acknowledgment = row.kind.endsWith("ACKNOWLEDGMENT");
  if (acknowledgment && !policy.acknowledgments) {
    await finish({ status: "CANCELLED", lastErrorCode: "EMAIL_ACK_DISABLED" });
    return;
  }
  const owner = row.contact ?? row.application;
  const parsed = emailNotificationSchema.safeParse({
    notificationId: row.id,
    kind: row.kind,
    locale: row.locale,
    ...(acknowledgment ? { recipient: owner?.email } : {}),
  });
  if (!owner || owner.locale !== row.locale || !parsed.success) {
    await finish({ status: "FAILED", lastErrorCode: "EMAIL_INVALID_NOTIFICATION" });
    return;
  }
  // Recheck ownership of the claim immediately before the irreversible SMTP operation.
  // A process suspended after this check may still send; expired claims are never retried automatically.
  const current = await db.emailOutbox.count({
    where: { ...guard, leaseUntil: { gt: new Date() } },
  });
  if (current !== 1) return;
  try {
    await sender.send(parsed.data);
  } catch (error) {
    const code = error instanceof EmailDeliveryError ? error.code : "EMAIL_SMTP_UNCONFIRMED";
    if (code === "EMAIL_SMTP_RETRYABLE" && row.attemptCount < EMAIL_MAX_ATTEMPTS) {
      await finish({
        status: "PENDING",
        lastErrorCode: code,
        nextAttemptAt: new Date(Date.now() + emailRetryDelay(row.attemptCount)),
      });
    } else if (
      code === "EMAIL_SMTP_RETRYABLE" ||
      code === "EMAIL_SMTP_REJECTED" ||
      code === "EMAIL_INVALID_NOTIFICATION"
    ) {
      await finish({ status: "FAILED", lastErrorCode: code });
    } else {
      await finish({ status: "UNCERTAIN", lastErrorCode: "EMAIL_SMTP_UNCONFIRMED" });
    }
    return;
  }
  // SENT means SMTP accepted, not inbox delivery. Failed DB acknowledgment leaves PROCESSING;
  // lease reconciliation marks it UNCERTAIN without sending another email.
  await finish({ status: "SENT", sentAt: new Date(), lastErrorCode: null });
}

// Explicit operator retry only for known non-acceptance; never reset an uncertain send.
export async function retryFailedEmail(db: PrismaClient, id: string): Promise<boolean> {
  const updated = await db.emailOutbox.updateMany({
    where: { id, status: "FAILED", generation: { lt: 2147483646 } },
    data: {
      status: "PENDING",
      attemptCount: 0,
      generation: { increment: 1 },
      nextAttemptAt: new Date(),
      lastErrorCode: null,
    },
  });
  return updated.count === 1;
}
