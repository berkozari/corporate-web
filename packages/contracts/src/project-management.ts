import { z } from "zod";
import {
  createProjectSchema,
  corporateContentIdSchema,
  projectTranslationInputSchema,
} from "./corporate-content.js";
import { paginatedResponseSchema } from "./pagination.js";

const fields = createProjectSchema.shape;
// Unwrap defaults before making fields optional: omitted PATCH fields must stay omitted.
const editable = z.strictObject({
  title: fields.title,
  slug: fields.slug,
  summary: fields.summary.unwrap(),
  body: fields.body.unwrap(),
  position: fields.position.unwrap(),
  isVisible: fields.isVisible.unwrap(),
  isFeatured: fields.isFeatured.unwrap(),
  clientId: fields.clientId.unwrap(),
});
export const updateProjectSchema = editable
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
export const projectListQuerySchema = z.strictObject({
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
  sortBy: z.enum(["position", "title", "slug", "createdAt", "updatedAt"]).default("position"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});
export const projectIdParamsSchema = z.strictObject({ id: corporateContentIdSchema });
export const projectTranslationParamsSchema = projectIdParamsSchema.extend({
  locale: z.literal("tr"),
});
export const projectMediaSchema = z.strictObject({ coverMediaId: z.uuidv4().nullable() });
export const projectDetailSchema = editable.extend({
  id: corporateContentIdSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const projectSummarySchema = projectDetailSchema.omit({ body: true });
export const projectTranslationSchema = projectTranslationInputSchema.extend({
  summary: fields.summary.unwrap(),
  body: fields.body.unwrap(),
  projectId: corporateContentIdSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const projectListResponseSchema = paginatedResponseSchema(projectSummarySchema);
export const projectDetailResponseSchema = z.strictObject({
  success: z.literal(true),
  data: projectDetailSchema,
});
export const projectTranslationResponseSchema = z.strictObject({
  success: z.literal(true),
  data: projectTranslationSchema,
});
export const projectTranslationListResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.array(projectTranslationSchema),
});
export const projectMediaResponseSchema = z.strictObject({
  success: z.literal(true),
  data: projectMediaSchema,
});
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
export type ProjectListQuery = z.infer<typeof projectListQuerySchema>;
