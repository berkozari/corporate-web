import { z } from "zod";
import {
  createFaqSchema,
  corporateContentIdSchema,
  faqTranslationInputSchema,
} from "./corporate-content.js";
import { paginatedResponseSchema } from "./pagination.js";

const fields = createFaqSchema.shape;
// Unwrap defaults before making fields optional: omitted PATCH fields must stay omitted.
const editable = z.strictObject({
  question: fields.question,
  answer: fields.answer,
  position: fields.position.unwrap(),
  isVisible: fields.isVisible.unwrap(),
  isFeatured: fields.isFeatured.unwrap(),
});
export const updateFaqSchema = editable.partial().refine((data) => Object.keys(data).length > 0);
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
export const faqListQuerySchema = z.strictObject({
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
  sortBy: z.enum(["position", "question", "createdAt", "updatedAt"]).default("position"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});
export const faqIdParamsSchema = z.strictObject({ id: corporateContentIdSchema });
export const faqTranslationParamsSchema = faqIdParamsSchema.extend({ locale: z.literal("tr") });
export const faqDetailSchema = editable.extend({
  id: corporateContentIdSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const faqSummarySchema = faqDetailSchema.omit({ answer: true });
export const faqTranslationSchema = faqTranslationInputSchema.extend({
  faqId: corporateContentIdSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const faqListResponseSchema = paginatedResponseSchema(faqSummarySchema);
export const faqDetailResponseSchema = z.strictObject({
  success: z.literal(true),
  data: faqDetailSchema,
});
export const faqTranslationResponseSchema = z.strictObject({
  success: z.literal(true),
  data: faqTranslationSchema,
});
export const faqTranslationListResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.array(faqTranslationSchema),
});
export type UpdateFaqInput = z.infer<typeof updateFaqSchema>;
export type FaqListQuery = z.infer<typeof faqListQuerySchema>;
