import { z } from "zod";
import {
  createCaseStudySchema,
  corporateContentIdSchema,
  caseStudyTranslationInputSchema,
} from "./corporate-content.js";
import { paginatedResponseSchema } from "./pagination.js";

const fields = createCaseStudySchema.shape;
// Unwrap defaults before making fields optional: omitted PATCH fields must stay omitted.
const editable = z.strictObject({
  title: fields.title,
  slug: fields.slug,
  problem: fields.problem.unwrap(),
  solution: fields.solution.unwrap(),
  outcome: fields.outcome.unwrap(),
  position: fields.position.unwrap(),
  isVisible: fields.isVisible.unwrap(),
  isFeatured: fields.isFeatured.unwrap(),
});
export const updateCaseStudySchema = editable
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
export const caseStudyListQuerySchema = z.strictObject({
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
  projectId: corporateContentIdSchema.optional(),
  sortBy: z.enum(["position", "title", "slug", "createdAt", "updatedAt"]).default("position"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});
export const caseStudyIdParamsSchema = z.strictObject({ id: corporateContentIdSchema });
export const caseStudyTranslationParamsSchema = caseStudyIdParamsSchema.extend({
  locale: z.literal("tr"),
});
export const caseStudyMediaSchema = z.strictObject({ coverMediaId: z.uuidv4().nullable() });
export const caseStudyDetailSchema = editable.extend({
  projectId: fields.projectId,
  id: corporateContentIdSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const caseStudySummarySchema = caseStudyDetailSchema.omit({
  problem: true,
  solution: true,
  outcome: true,
});
export const caseStudyTranslationSchema = caseStudyTranslationInputSchema.extend({
  problem: fields.problem.unwrap(),
  solution: fields.solution.unwrap(),
  outcome: fields.outcome.unwrap(),
  caseStudyId: corporateContentIdSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const caseStudyListResponseSchema = paginatedResponseSchema(caseStudySummarySchema);
export const caseStudyDetailResponseSchema = z.strictObject({
  success: z.literal(true),
  data: caseStudyDetailSchema,
});
export const caseStudyTranslationResponseSchema = z.strictObject({
  success: z.literal(true),
  data: caseStudyTranslationSchema,
});
export const caseStudyTranslationListResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.array(caseStudyTranslationSchema),
});
export const caseStudyMediaResponseSchema = z.strictObject({
  success: z.literal(true),
  data: caseStudyMediaSchema,
});
export type UpdateCaseStudyInput = z.infer<typeof updateCaseStudySchema>;
export type CaseStudyListQuery = z.infer<typeof caseStudyListQuerySchema>;
