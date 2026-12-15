import { z } from "zod";
import {
  createTeamMemberSchema,
  corporateContentIdSchema,
  teamMemberTranslationInputSchema,
} from "./corporate-content.js";
import { paginatedResponseSchema } from "./pagination.js";

const fields = createTeamMemberSchema.shape;
// Unwrap defaults before making fields optional: omitted PATCH fields must stay omitted.
const editable = z.strictObject({
  name: fields.name,
  role: fields.role,
  bio: fields.bio.unwrap(),
  position: fields.position.unwrap(),
  isVisible: fields.isVisible.unwrap(),
  isFeatured: fields.isFeatured.unwrap(),
});
export const updateTeamMemberSchema = editable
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
export const teamMemberListQuerySchema = z.strictObject({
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
  sortBy: z.enum(["position", "name", "role", "createdAt", "updatedAt"]).default("position"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});
export const teamMemberIdParamsSchema = z.strictObject({ id: corporateContentIdSchema });
export const teamMemberTranslationParamsSchema = teamMemberIdParamsSchema.extend({
  locale: z.literal("tr"),
});
export const teamMemberMediaSchema = z.strictObject({ photoMediaId: z.uuidv4().nullable() });
export const teamMemberDetailSchema = editable.extend({
  id: corporateContentIdSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const teamMemberSummarySchema = teamMemberDetailSchema.omit({ bio: true });
export const teamMemberTranslationSchema = teamMemberTranslationInputSchema.extend({
  bio: fields.bio.unwrap(),
  teamMemberId: corporateContentIdSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const teamMemberListResponseSchema = paginatedResponseSchema(teamMemberSummarySchema);
export const teamMemberDetailResponseSchema = z.strictObject({
  success: z.literal(true),
  data: teamMemberDetailSchema,
});
export const teamMemberTranslationResponseSchema = z.strictObject({
  success: z.literal(true),
  data: teamMemberTranslationSchema,
});
export const teamMemberTranslationListResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.array(teamMemberTranslationSchema),
});
export const teamMemberMediaResponseSchema = z.strictObject({
  success: z.literal(true),
  data: teamMemberMediaSchema,
});
export type UpdateTeamMemberInput = z.infer<typeof updateTeamMemberSchema>;
export type TeamMemberListQuery = z.infer<typeof teamMemberListQuerySchema>;
