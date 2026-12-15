import { z } from "zod";
import {
  createServiceSchema,
  corporateContentIdSchema,
  serviceTranslationInputSchema,
} from "./corporate-content.js";
import { paginatedResponseSchema } from "./pagination.js";

const fields = createServiceSchema.shape;
// Unwrap defaults before making fields optional: omitted PATCH fields must stay omitted.
const editable = z.strictObject({
  title: fields.title,
  slug: fields.slug,
  summary: fields.summary.unwrap(),
  body: fields.body.unwrap(),
  position: fields.position.unwrap(),
  isVisible: fields.isVisible.unwrap(),
  isFeatured: fields.isFeatured.unwrap(),
});
export const updateServiceSchema = editable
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
export const serviceListQuerySchema = z.strictObject({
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
  sortBy: z.enum(["position", "title", "slug", "createdAt", "updatedAt"]).default("position"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});
export const serviceIdParamsSchema = z.strictObject({ id: corporateContentIdSchema });
export const serviceTranslationParamsSchema = serviceIdParamsSchema.extend({
  locale: z.literal("tr"),
});
export const serviceMediaSchema = z.strictObject({ coverMediaId: z.uuidv4().nullable() });
export const serviceDetailSchema = editable.extend({
  id: corporateContentIdSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const serviceSummarySchema = serviceDetailSchema.omit({ body: true });
export const serviceTranslationSchema = serviceTranslationInputSchema.extend({
  summary: fields.summary.unwrap(),
  body: fields.body.unwrap(),
  serviceId: corporateContentIdSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const serviceListResponseSchema = paginatedResponseSchema(serviceSummarySchema);
export const serviceDetailResponseSchema = z.strictObject({
  success: z.literal(true),
  data: serviceDetailSchema,
});
export const serviceTranslationResponseSchema = z.strictObject({
  success: z.literal(true),
  data: serviceTranslationSchema,
});
export const serviceTranslationListResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.array(serviceTranslationSchema),
});
export const serviceMediaResponseSchema = z.strictObject({
  success: z.literal(true),
  data: serviceMediaSchema,
});
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;
export type ServiceListQuery = z.infer<typeof serviceListQuerySchema>;
