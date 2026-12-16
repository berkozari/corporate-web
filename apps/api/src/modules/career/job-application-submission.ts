import { createEmailOutbox } from "../email/email-outbox.js";
import { readEmailOutboxPolicy } from "../email/email-outbox-policy.js";
import { randomUUID } from "node:crypto";
import type { CreateJobApplicationInput } from "@corporate-web/contracts";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { cvChecksum, cvStorageKey } from "./career-cv.js";
import { putCareerCv, deleteCareerCv } from "./career-cv-storage.js";
import { isJobOpeningReady } from "./job-opening-policy.js";
import { logger } from "../../lib/logger.js";
const missing = () =>
  new AppError("Job opening is not accepting applications", 404, "JOB_NOT_FOUND");
const content = (row: {
  title: string;
  slug: string;
  department: string;
  location: string;
  summary: string;
  description: string;
}) => ({
  title: row.title,
  slug: row.slug,
  department: row.department,
  location: row.location,
  summary: row.summary,
  description: row.description,
});
export function assertCareerNotice(version: string, configured: string | undefined): void {
  if (!configured)
    throw new AppError("Applications temporarily unavailable", 503, "SERVICE_UNAVAILABLE");
  if (version !== configured)
    throw new AppError(
      "Privacy notice changed; reload before retrying",
      409,
      "CAREER_NOTICE_VERSION_CONFLICT",
    );
}
export async function submitJobApplication(
  db: PrismaClient,
  input: CreateJobApplicationInput,
  bytes: Buffer,
): Promise<{ accepted: true }> {
  // Cheap precheck avoids storage writes for clearly unavailable jobs. The locked check is authoritative.
  const first = await db.jobOpening.findUnique({
    where: { id: input.jobId },
    select: { status: true, publishedAt: true, applicationDeadline: true },
  });
  if (
    !first ||
    first.status !== "PUBLISHED" ||
    !first.publishedAt ||
    first.publishedAt > new Date() ||
    (first.applicationDeadline && first.applicationDeadline <= new Date())
  )
    throw missing();
  const policy = readEmailOutboxPolicy(process.env);
  const documentId = randomUUID();
  await putCareerCv(documentId, bytes);
  let callbackCompleted = false;
  try {
    await db.$transaction(
      async (tx) => {
        // All job mutations use parent updates; FOR UPDATE serializes with close/edit/delete.
        const locked = await tx.$queryRaw<
          { id: string }[]
        >`SELECT id FROM job_openings WHERE id = ${input.jobId}::uuid FOR UPDATE`;
        if (locked.length !== 1) throw missing();
        const job = await tx.jobOpening.findUnique({
          where: { id: input.jobId },
          include: { translations: { where: { locale: "tr" } } },
        });
        const now = new Date();
        const tr = job?.translations[0];
        if (
          !job ||
          job.status !== "PUBLISHED" ||
          !job.publishedAt ||
          job.publishedAt > now ||
          !tr ||
          !isJobOpeningReady(content(job), content(tr), job.applicationDeadline, now)
        )
          throw missing();
        const application = await tx.jobApplication.create({
          data: {
            jobId: input.jobId,
            fullName: input.fullName,
            email: input.email,
            phone: input.phone,
            locale: input.locale,
            coverLetter: input.coverLetter,
            privacyNoticeVersion: input.privacyNoticeVersion,
            privacyAcknowledgedAt: now,
            document: {
              create: {
                id: documentId,
                storageKey: cvStorageKey(documentId),
                mimeType: "application/pdf",
                sizeBytes: bytes.length,
                checksumSha256: cvChecksum(bytes),
                status: "QUARANTINED",
              },
            },
          },
          select: { id: true },
        });
        await createEmailOutbox(tx, { applicationId: application.id }, input.locale, policy);
        callbackCompleted = true;
      },
      { isolationLevel: "ReadCommitted", timeout: 15000 },
    );
  } catch (error) {
    // If callback completed, commit outcome can be unknown. Never remove a potentially referenced object.
    if (!callbackCompleted) {
      try {
        await deleteCareerCv(documentId);
      } catch {
        logger.warn(
          { errorCode: "CAREER_CV_CLEANUP_PENDING" },
          "CV cleanup requires reconciliation",
        );
      }
    } else
      logger.warn(
        { errorCode: "CAREER_APPLICATION_COMMIT_UNCERTAIN" },
        "CV reconciliation required",
      );
    throw error;
  }
  return { accepted: true };
}
