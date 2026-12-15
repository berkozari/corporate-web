import { z } from "zod";
import {
  createTestimonialSchema,
  corporateContentIdSchema,
  testimonialTranslationInputSchema,
} from "./corporate-content.js";
import { paginatedResponseSchema } from "./pagination.js";

const fields = createTestimonialSchema.shape;
// Unwrap defaults before making fields optional: omitted PATCH fields must stay omitted.
const editable = z.strictObject({
  authorName: fields.authorName,
  authorRole: fields.authorRole.unwrap(),
  quote: fields.quote,
  clientId: fields.clientId.unwrap(),
  position: fields.position.unwrap(),
  isVisible: fields.isVisible.unwrap(),
  isFeatured: fields.isFeatured.unwrap(),
});
export const updateTestimonialSchema = editable
  .partial()
  .refine((data) => Object.keys(data).length > 0);
const integer = (max: number) =>
  z
    .union([
      z.number(),
      z
        .string()
        .regex(/^[0-9]+$/)
        .transform(Number),
    ])
    .pipe(z.number().int().min(1).max(max));
const flag = z.enum(["true", "false"]).transform((value) => value === "true");
export const testimonialListQuerySchema = z.strictObject({
  page: integer(10000).default(1),
  limit: integer(100).default(20),
  search: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .refine((value) => !value.includes("\0"))
    .optional(),
  isVisible: flag.optional(),
  isFeatured: flag.optional(),
  clientId: corporateContentIdSchema.optional(),
  sortBy: z
    .enum(["position", "authorName", "authorRole", "createdAt", "updatedAt"])
    .default("position"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});
export const testimonialIdParamsSchema = z.strictObject({ id: corporateContentIdSchema });
export const testimonialTranslationParamsSchema = testimonialIdParamsSchema.extend({
  locale: z.literal("tr"),
});
export const testimonialDetailSchema = editable.extend({
  id: corporateContentIdSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const testimonialSummarySchema = testimonialDetailSchema.omit({ quote: true });
export const testimonialTranslationSchema = testimonialTranslationInputSchema.extend({
  authorRole: fields.authorRole.unwrap(),
  testimonialId: corporateContentIdSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const testimonialListResponseSchema = paginatedResponseSchema(testimonialSummarySchema);
export const testimonialDetailResponseSchema = z.strictObject({
  success: z.literal(true),
  data: testimonialDetailSchema,
});
export const testimonialTranslationResponseSchema = z.strictObject({
  success: z.literal(true),
  data: testimonialTranslationSchema,
});
export const testimonialTranslationListResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.array(testimonialTranslationSchema),
});
export type UpdateTestimonialInput = z.infer<typeof updateTestimonialSchema>;
export type TestimonialListQuery = z.infer<typeof testimonialListQuerySchema>;
