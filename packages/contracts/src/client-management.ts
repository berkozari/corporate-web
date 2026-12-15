import { z } from "zod";
import {
  createClientSchema,
  corporateContentIdSchema,
  clientTranslationInputSchema,
} from "./corporate-content.js";
import { paginatedResponseSchema } from "./pagination.js";

const fields = createClientSchema.shape;
// Unwrap defaults before making fields optional: omitted PATCH fields must stay omitted.
const editable = z.strictObject({
  name: fields.name,
  description: fields.description.unwrap(),
  position: fields.position.unwrap(),
  isVisible: fields.isVisible.unwrap(),
  isFeatured: fields.isFeatured.unwrap(),
});
export const updateClientSchema = editable.partial().refine((data) => Object.keys(data).length > 0);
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
export const clientListQuerySchema = z.strictObject({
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
  sortBy: z.enum(["position", "name", "createdAt", "updatedAt"]).default("position"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});
export const clientIdParamsSchema = z.strictObject({ id: corporateContentIdSchema });
export const clientTranslationParamsSchema = clientIdParamsSchema.extend({
  locale: z.literal("tr"),
});
export const clientMediaSchema = z.strictObject({ logoMediaId: z.uuidv4().nullable() });
export const clientDetailSchema = editable.extend({
  id: corporateContentIdSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const clientSummarySchema = clientDetailSchema.omit({ description: true });
export const clientTranslationSchema = clientTranslationInputSchema.extend({
  description: fields.description.unwrap(),
  clientId: corporateContentIdSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const clientListResponseSchema = paginatedResponseSchema(clientSummarySchema);
export const clientDetailResponseSchema = z.strictObject({
  success: z.literal(true),
  data: clientDetailSchema,
});
export const clientTranslationResponseSchema = z.strictObject({
  success: z.literal(true),
  data: clientTranslationSchema,
});
export const clientTranslationListResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.array(clientTranslationSchema),
});
export const clientMediaResponseSchema = z.strictObject({
  success: z.literal(true),
  data: clientMediaSchema,
});
export type UpdateClientInput = z.infer<typeof updateClientSchema>;
export type ClientListQuery = z.infer<typeof clientListQuerySchema>;
