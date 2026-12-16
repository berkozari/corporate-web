import { z } from "zod";
import {
  createJobApplicationSchema,
  CAREER_CV_MAX_BYTES,
  contactCareerLocaleSchema,
  jobApplicationStatusSchema,
  jobApplicationDocumentStatusSchema,
  internalContactCareerNoteSchema,
} from "./contact-career.js";
import { contactManagementPageQuerySchema } from "./contact-management.js";
import { paginatedResponseSchema } from "./pagination.js";

export const CAREER_CV_BASE64_MAX = Math.ceil(CAREER_CV_MAX_BYTES / 3) * 4;
export const publicJobApplicationSchema = createJobApplicationSchema.extend({
  cvBase64: z.string().min(1).max(CAREER_CV_BASE64_MAX),
  website: z.literal("").optional(),
});
export const jobApplicationAcceptedSchema = z.strictObject({
  success: z.literal(true),
  data: z.strictObject({ accepted: z.literal(true) }),
});
export const jobApplicationIdSchema = z.strictObject({ id: z.uuid() });
export const jobApplicationListQuerySchema = contactManagementPageQuerySchema.extend({
  jobId: z.uuid().optional(),
  status: jobApplicationStatusSchema.optional(),
  locale: contactCareerLocaleSchema.optional(),
});
export const jobApplicationStatusCommandSchema = z.strictObject({
  expectedVersion: z.number().int().min(0).max(2147483646),
  status: jobApplicationStatusSchema,
});
export const jobApplicationNoteInputSchema = internalContactCareerNoteSchema;
const date = z.iso.datetime();
export const jobApplicationSummarySchema = z.strictObject({
  id: z.uuid(),
  jobId: z.uuid(),
  status: jobApplicationStatusSchema,
  locale: contactCareerLocaleSchema,
  version: z.number().int().nonnegative(),
  createdAt: date,
  updatedAt: date,
});
export const jobApplicationDetailSchema = jobApplicationSummarySchema.extend({
  fullName: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
  coverLetter: z.string(),
  privacyNoticeVersion: z.string(),
  privacyAcknowledgedAt: date,
  document: z
    .strictObject({
      status: jobApplicationDocumentStatusSchema,
      sizeBytes: z.number().int().positive().max(CAREER_CV_MAX_BYTES),
      scannedAt: date.nullable(),
    })
    .nullable(),
});
export const jobApplicationNoteSchema = z.strictObject({
  id: z.uuid(),
  applicationId: z.uuid(),
  authorId: z.uuid().nullable(),
  body: z.string(),
  createdAt: date,
});
export const jobApplicationEventSchema = z.strictObject({
  id: z.uuid(),
  applicationId: z.uuid(),
  actorId: z.uuid().nullable(),
  fromStatus: jobApplicationStatusSchema,
  toStatus: jobApplicationStatusSchema,
  version: z.number().int().positive(),
  createdAt: date,
});
const response = <T extends z.ZodType>(data: T) =>
  z.strictObject({ success: z.literal(true), data });
export const jobApplicationListResponseSchema = paginatedResponseSchema(
  jobApplicationSummarySchema,
);
export const jobApplicationDetailResponseSchema = response(jobApplicationDetailSchema);
export const jobApplicationNoteResponseSchema = response(jobApplicationNoteSchema);
export const jobApplicationNotesResponseSchema = paginatedResponseSchema(jobApplicationNoteSchema);
export const jobApplicationEventsResponseSchema =
  paginatedResponseSchema(jobApplicationEventSchema);
export type JobApplicationListQuery = z.infer<typeof jobApplicationListQuerySchema>;
export type JobApplicationStatusCommand = z.infer<typeof jobApplicationStatusCommandSchema>;
export type JobApplicationStatus = z.infer<typeof jobApplicationStatusSchema>;
