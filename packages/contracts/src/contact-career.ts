import { z } from "zod";
import { corporateContentSlugSchema } from "./corporate-content.js";

export const contactCareerLocaleSchema = z.enum(["en", "tr"]);
export const contactSubmissionStatusSchema = z.enum([
  "NEW",
  "IN_PROGRESS",
  "RESOLVED",
  "SPAM",
  "ARCHIVED",
]);
export const jobOpeningStatusSchema = z.enum(["DRAFT", "PUBLISHED", "CLOSED", "ARCHIVED"]);
export const jobEmploymentTypeSchema = z.enum([
  "FULL_TIME",
  "PART_TIME",
  "CONTRACT",
  "INTERNSHIP",
  "TEMPORARY",
]);
export const jobWorkplaceTypeSchema = z.enum(["ON_SITE", "HYBRID", "REMOTE"]);
export const jobApplicationStatusSchema = z.enum([
  "NEW",
  "UNDER_REVIEW",
  "SHORTLISTED",
  "INTERVIEW",
  "HIRED",
  "REJECTED",
  "WITHDRAWN",
]);
export const jobApplicationDocumentStatusSchema = z.enum(["QUARANTINED", "CLEAN", "REJECTED"]);
export const CAREER_CV_MAX_BYTES = 5 * 1024 * 1024;

// Reject control characters and unpaired UTF-16 surrogates, not legitimate localized text.
function isSafeText(value: string, multiline: boolean): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (multiline && (code === 9 || code === 10 || code === 13)) continue;
    if (code < 32 || (code >= 127 && code <= 159) || (code >= 0xd800 && code <= 0xdfff))
      return false;
  }
  return true;
}
const label = (max: number) =>
  z
    .string()
    .max(max)
    .refine((s) => isSafeText(s, false))
    .transform((s) => s.trim())
    .pipe(z.string().min(1));
const text = (max: number) =>
  z
    .string()
    .max(max)
    .refine((s) => isSafeText(s, true));
const phone = z
  .string()
  .max(32)
  .refine((s) => isSafeText(s, false))
  .transform((s) => s.trim())
  .pipe(
    z
      .string()
      .regex(/^\+?[0-9 ()-]+$/)
      .refine((s) => s.replace(/[^0-9]/g, "").length >= 7),
  )
  .nullable()
  .default(null);
const noticeVersion = z
  .string()
  .min(1)
  .max(64)
  .refine((s) => /^[A-Za-z0-9][A-Za-z0-9._-]*$/.exec(s)?.[0] === s);
const submissionIdentity = z.strictObject({
  fullName: label(120),
  email: z
    .string()
    .max(254)
    .refine((s) => isSafeText(s, false))
    .transform((s) => s.trim())
    .pipe(z.email()),
  phone,
  locale: contactCareerLocaleSchema,
  privacyNoticeVersion: noticeVersion,
  privacyNoticeAcknowledged: z.literal(true),
});
export const createContactSubmissionSchema = submissionIdentity.extend({
  subject: label(200),
  message: text(5000).refine((s) => s.trim().length > 0),
});
export const jobOpeningContentSchema = z.strictObject({
  title: label(255),
  slug: corporateContentSlugSchema,
  department: label(120),
  location: label(160),
  summary: text(500).default(""),
  description: text(20000).default(""),
});
export const createJobOpeningSchema = jobOpeningContentSchema.extend({
  employmentType: jobEmploymentTypeSchema,
  workplaceType: jobWorkplaceTypeSchema,
  applicationDeadline: z.iso.datetime({ offset: true }).nullable().default(null),
});
export const jobOpeningTranslationInputSchema = jobOpeningContentSchema.extend({
  locale: z.literal("tr"),
});
// Metadata only: the later submission service must verify the job, notice version and CV bytes.
export const createJobApplicationSchema = submissionIdentity.extend({
  jobId: z.uuid(),
  coverLetter: text(5000).default(""),
});
export const internalContactCareerNoteSchema = z.strictObject({
  body: text(2000).refine((s) => s.trim().length > 0),
});
// Internal metadata, never a public upload request or a claim that a file has been scanned.
export const careerCvMetadataSchema = z.strictObject({
  mimeType: z.literal("application/pdf"),
  sizeBytes: z.number().int().min(1).max(CAREER_CV_MAX_BYTES),
  checksumSha256: z
    .string()
    .length(64)
    .regex(/^[a-f0-9]{64}$/),
});
export type CreateContactSubmissionInput = z.infer<typeof createContactSubmissionSchema>;
export type CreateJobOpeningInput = z.infer<typeof createJobOpeningSchema>;
export type JobOpeningTranslationInput = z.infer<typeof jobOpeningTranslationInputSchema>;
export type CreateJobApplicationInput = z.infer<typeof createJobApplicationSchema>;
export type CareerCvMetadata = z.infer<typeof careerCvMetadataSchema>;
