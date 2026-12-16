import { z } from "zod";
import {
  contactCareerLocaleSchema,
  contactSubmissionStatusSchema,
  internalContactCareerNoteSchema,
} from "./contact-career.js";
import { paginatedResponseSchema } from "./pagination.js";

const positive = (max: number, fallback: number) =>
  z
    .string()
    .max(10)
    .regex(/^[1-9][0-9]*$/)
    .transform(Number)
    .pipe(z.number().int().min(1).max(max))
    .optional()
    .transform((value) => value ?? fallback);
export const contactManagementPageQuerySchema = z.strictObject({
  page: positive(1000, 1),
  limit: positive(50, 20),
});
export const contactManagementListQuerySchema = contactManagementPageQuerySchema.extend({
  status: contactSubmissionStatusSchema.optional(),
  locale: contactCareerLocaleSchema.optional(),
});
export const contactManagementIdParamsSchema = z.strictObject({ id: z.uuid() });
export const contactStatusCommandSchema = z.strictObject({
  expectedVersion: z.number().int().min(0).max(2147483646),
  status: contactSubmissionStatusSchema,
});
export const createContactNoteSchema = internalContactCareerNoteSchema;
const date = z.iso.datetime();
export const contactManagementSummarySchema = z.strictObject({
  id: z.uuid(),
  fullName: z.string().max(120),
  subject: z.string().max(200),
  locale: contactCareerLocaleSchema,
  status: contactSubmissionStatusSchema,
  version: z.number().int().nonnegative(),
  createdAt: date,
  updatedAt: date,
});
export const contactManagementDetailSchema = contactManagementSummarySchema.extend({
  email: z.string().max(254),
  phone: z.string().max(32).nullable(),
  message: z.string().max(5000),
  privacyNoticeVersion: z.string().max(64),
  privacyAcknowledgedAt: date,
});
export const contactManagementNoteSchema = z.strictObject({
  id: z.uuid(),
  submissionId: z.uuid(),
  authorId: z.uuid().nullable(),
  body: z.string().max(2000),
  createdAt: date,
});
export const contactManagementEventSchema = z.strictObject({
  id: z.uuid(),
  submissionId: z.uuid(),
  actorId: z.uuid().nullable(),
  fromStatus: contactSubmissionStatusSchema,
  toStatus: contactSubmissionStatusSchema,
  version: z.number().int().positive(),
  createdAt: date,
});
export const contactManagementListResponseSchema = paginatedResponseSchema(
  contactManagementSummarySchema,
);
export const contactManagementDetailResponseSchema = z.strictObject({
  success: z.literal(true),
  data: contactManagementDetailSchema,
});
export const contactManagementNoteResponseSchema = z.strictObject({
  success: z.literal(true),
  data: contactManagementNoteSchema,
});
export const contactManagementNotesResponseSchema = paginatedResponseSchema(
  contactManagementNoteSchema,
);
export const contactManagementEventsResponseSchema = paginatedResponseSchema(
  contactManagementEventSchema,
);
export type ContactManagementListQuery = z.infer<typeof contactManagementListQuerySchema>;
export type ContactManagementPageQuery = z.infer<typeof contactManagementPageQuerySchema>;
export type ContactStatusCommand = z.infer<typeof contactStatusCommandSchema>;
export type ContactStatus = z.infer<typeof contactSubmissionStatusSchema>;
