import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { cvStorageKey } from "../career/career-cv.js";
import { cutoff, type RetentionPolicy } from "./retention-policy.js";

export function retentionFilters(policy: RetentionPolicy, now: Date) {
  const contactCutoff = cutoff(now, policy.CONTACT_RETENTION_DAYS);
  const applicationCutoff = cutoff(now, policy.CAREER_APPLICATION_RETENTION_DAYS);
  const cvCutoff = cutoff(now, policy.CAREER_CV_RETENTION_DAYS);
  const contact: Prisma.ContactSubmissionWhereInput = {
    status: { in: ["RESOLVED", "SPAM", "ARCHIVED"] },
    updatedAt: { lte: contactCutoff },
    notes: { none: { createdAt: { gt: contactCutoff } } },
    events: { none: { createdAt: { gt: contactCutoff } } },
    emailOutbox: {
      none: {
        OR: [{ status: { notIn: ["SENT", "CANCELLED"] } }, { updatedAt: { gt: contactCutoff } }],
      },
    },
  };
  const application: Prisma.JobApplicationWhereInput = {
    status: { in: ["REJECTED", "WITHDRAWN"] },
    updatedAt: { lte: applicationCutoff },
    notes: { none: { createdAt: { gt: applicationCutoff } } },
    events: { none: { createdAt: { gt: applicationCutoff } } },
    emailOutbox: {
      none: {
        OR: [
          { status: { notIn: ["SENT", "CANCELLED"] } },
          { updatedAt: { gt: applicationCutoff } },
        ],
      },
    },
    OR: [{ document: { is: null } }, { document: { is: { updatedAt: { lte: cvCutoff } } } }],
  };
  return { contact, application };
}

// Only the offline maintenance CLI may apply. The lock serializes maintenance
// transactions and blocks concurrent database writes, not external SMTP or uploads.
export async function runRetention(
  db: PrismaClient,
  policy: RetentionPolicy,
  apply: boolean,
  removeCv: (id: string) => Promise<void>,
  now = new Date(),
  scope?: { contactIds: string[]; applicationIds: string[] },
) {
  if (
    apply &&
    (policy.CONTACT_CAREER_RETENTION_ENABLED !== "true" ||
      policy.CONTACT_CAREER_RETENTION_DRY_RUN !== "false")
  )
    throw new Error("Retention apply disabled");
  const filters = retentionFilters(policy, now);
  if (scope) {
    filters.contact.id = { in: scope.contactIds };
    filters.application.id = { in: scope.applicationIds };
  }
  const report = {
    contacts: 0,
    applications: 0,
    deletedContacts: 0,
    deletedApplications: 0,
    failures: 0,
  };
  const candidates = await db.$transaction(
    async (tx) => ({
      contacts: await tx.contactSubmission.findMany({
        where: filters.contact,
        select: { id: true },
        orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
        take: 25,
      }),
      applications: await tx.jobApplication.findMany({
        where: filters.application,
        select: { id: true },
        orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
        take: 25,
      }),
    }),
    { isolationLevel: "RepeatableRead" },
  );
  report.contacts = candidates.contacts.length;
  report.applications = candidates.applications.length;
  if (!apply) return report;
  for (const item of candidates.contacts) {
    try {
      const removed = await db.$transaction(
        async (tx) => {
          await lockRetention(tx);
          return (
            await tx.contactSubmission.deleteMany({ where: { ...filters.contact, id: item.id } })
          ).count;
        },
        { timeout: 30000 },
      );
      report.deletedContacts += removed;
    } catch {
      report.failures++;
    }
  }
  for (const item of candidates.applications) {
    try {
      const removed = await db.$transaction(
        async (tx) => {
          await lockRetention(tx);
          const row = await tx.jobApplication.findFirst({
            where: { ...filters.application, id: item.id },
            select: { id: true, document: { select: { id: true, storageKey: true } } },
          });
          if (!row) return 0;
          if (row.document) {
            if (cvStorageKey(row.document.id) !== row.document.storageKey)
              throw new Error("Invalid CV key");
            // If S3 fails, metadata stays. If commit fails after S3 deletion, retry
            // the idempotent deletion while the application remains offline.
            await removeCv(row.document.id);
            await tx.jobApplicationDocument.delete({ where: { id: row.document.id } });
          }
          await tx.jobApplication.delete({ where: { id: row.id } });
          return 1;
        },
        { timeout: 30000 },
      );
      report.deletedApplications += removed;
    } catch {
      report.failures++;
    }
  }
  return report;
}
async function lockRetention(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`SET LOCAL lock_timeout = '3s'`;
  await tx.$executeRaw`LOCK TABLE contact_submissions, job_applications, contact_submission_notes, contact_submission_events, job_application_notes, job_application_events, job_application_documents, email_outbox IN SHARE ROW EXCLUSIVE MODE`;
}
