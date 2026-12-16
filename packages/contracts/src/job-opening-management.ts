import { z } from "zod";
import {
  contactCareerLocaleSchema,
  createJobOpeningSchema,
  jobOpeningContentSchema,
  jobOpeningStatusSchema,
  jobEmploymentTypeSchema,
  jobWorkplaceTypeSchema,
  jobOpeningTranslationInputSchema,
} from "./contact-career.js";
import { corporateContentSlugSchema } from "./corporate-content.js";
import { contactManagementPageQuerySchema } from "./contact-management.js";
import { paginatedResponseSchema } from "./pagination.js";

const version = z.number().int().min(0).max(2147483646);
export const jobOpeningVersionSchema = z.strictObject({ expectedVersion: version });
export const replaceJobOpeningSchema = createJobOpeningSchema.extend({ expectedVersion: version });
export const replaceJobOpeningTranslationSchema = jobOpeningTranslationInputSchema.extend({
  expectedVersion: version,
});
export const jobOpeningStatusCommandSchema = jobOpeningVersionSchema.extend({
  status: jobOpeningStatusSchema,
});
export const jobOpeningIdParamsSchema = z.strictObject({ id: z.uuid() });
const filters = {
  employmentType: jobEmploymentTypeSchema.optional(),
  workplaceType: jobWorkplaceTypeSchema.optional(),
};
export const jobOpeningAdminListQuerySchema = contactManagementPageQuerySchema.extend({
  ...filters,
  status: jobOpeningStatusSchema.optional(),
});
export const publicJobOpeningListQuerySchema = contactManagementPageQuerySchema.extend({
  ...filters,
  locale: contactCareerLocaleSchema,
});
export const publicJobOpeningParamsSchema = z.strictObject({
  locale: contactCareerLocaleSchema,
  slug: corporateContentSlugSchema,
});
const date = z.iso.datetime();
const shared = z.strictObject({
  id: z.uuid(),
  employmentType: jobEmploymentTypeSchema,
  workplaceType: jobWorkplaceTypeSchema,
  applicationDeadline: date.nullable(),
  publishedAt: date.nullable(),
});
const content = z.strictObject({
  title: z.string().min(1).max(255),
  slug: corporateContentSlugSchema,
  department: z.string().min(1).max(120),
  location: z.string().min(1).max(160),
  summary: z.string().max(500),
  description: z.string().max(20000),
});
const adminShared = shared.extend({
  status: jobOpeningStatusSchema,
  version: z.number().int().nonnegative(),
  createdAt: date,
  updatedAt: date,
});
export const jobOpeningAdminSummarySchema = adminShared.extend(
  content.omit({ description: true }).shape,
);
export const jobOpeningAdminDetailSchema = adminShared
  .extend(content.shape)
  .extend({ translation: content.extend({ locale: z.literal("tr") }).nullable() });
export const publicJobOpeningDetailSchema = shared.extend(content.shape).extend({
  publishedAt: date,
  locale: contactCareerLocaleSchema,
  alternateSlug: corporateContentSlugSchema,
});
export const publicJobOpeningSummarySchema = publicJobOpeningDetailSchema.omit({
  description: true,
});
export const jobOpeningAdminListResponseSchema = paginatedResponseSchema(
  jobOpeningAdminSummarySchema,
);
export const jobOpeningAdminDetailResponseSchema = z.strictObject({
  success: z.literal(true),
  data: jobOpeningAdminDetailSchema,
});
export const publicJobOpeningListResponseSchema = paginatedResponseSchema(
  publicJobOpeningSummarySchema,
);
export const publicJobOpeningDetailResponseSchema = z.strictObject({
  success: z.literal(true),
  data: publicJobOpeningDetailSchema,
});
export function isCompleteJobContent(input: unknown): boolean {
  const result = jobOpeningContentSchema.safeParse(input);
  return (
    result.success &&
    result.data.summary.trim().length > 0 &&
    result.data.description.trim().length > 0
  );
}
export type JobOpeningVersion = z.infer<typeof jobOpeningVersionSchema>;
export type ReplaceJobOpening = z.infer<typeof replaceJobOpeningSchema>;
export type ReplaceJobOpeningTranslation = z.infer<typeof replaceJobOpeningTranslationSchema>;
export type JobOpeningStatusCommand = z.infer<typeof jobOpeningStatusCommandSchema>;
export type JobOpeningAdminListQuery = z.infer<typeof jobOpeningAdminListQuerySchema>;
export type PublicJobOpeningListQuery = z.infer<typeof publicJobOpeningListQuerySchema>;
export type JobOpeningStatus = z.infer<typeof jobOpeningStatusSchema>;
