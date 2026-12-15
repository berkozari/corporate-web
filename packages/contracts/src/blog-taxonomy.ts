import { z } from "zod";
import {
  blogIdSchema,
  createBlogCategorySchema,
  blogPostRelationshipsSchema,
  blogCategoryTranslationInputSchema,
  blogTagTranslationInputSchema,
} from "./blog-content.js";
import { paginatedResponseSchema } from "./pagination.js";

const fields = createBlogCategorySchema.shape;
const taxonomyFields = z.strictObject({
  name: fields.name,
  slug: fields.slug,
  description: fields.description.unwrap(),
});
export const updateBlogTaxonomySchema = taxonomyFields
  .partial()
  .refine((value) => Object.keys(value).length > 0);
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
export const blogTaxonomyListQuerySchema = z.strictObject({
  page: integer(10000).default(1),
  limit: integer(100).default(20),
  search: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .refine((value) => !value.includes("\0"))
    .optional(),
  sortBy: z.enum(["name", "slug", "createdAt", "updatedAt"]).default("name"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});
const timestamps = { createdAt: z.iso.datetime(), updatedAt: z.iso.datetime() };
export const blogTaxonomyDetailSchema = taxonomyFields.extend({ id: blogIdSchema, ...timestamps });
export const blogCategoryTranslationSchema = blogCategoryTranslationInputSchema.extend({
  description: fields.description.unwrap(),
  categoryId: blogIdSchema,
  ...timestamps,
});
export const blogTagTranslationSchema = blogTagTranslationInputSchema.extend({
  description: fields.description.unwrap(),
  tagId: blogIdSchema,
  ...timestamps,
});
const success = <T extends z.ZodType>(data: T) =>
  z.strictObject({ success: z.literal(true), data });
export const blogTaxonomyDetailResponseSchema = success(blogTaxonomyDetailSchema);
export const blogTaxonomyListResponseSchema = paginatedResponseSchema(blogTaxonomyDetailSchema);
export const blogCategoryTranslationResponseSchema = success(blogCategoryTranslationSchema);
export const blogCategoryTranslationListResponseSchema = success(
  z.array(blogCategoryTranslationSchema),
);
export const blogTagTranslationResponseSchema = success(blogTagTranslationSchema);
export const blogTagTranslationListResponseSchema = success(z.array(blogTagTranslationSchema));
export const replaceBlogPostRelationshipsSchema = z.strictObject({
  expected: blogPostRelationshipsSchema,
  next: blogPostRelationshipsSchema,
});
export const blogPostRelationshipsResponseSchema = success(blogPostRelationshipsSchema);
export type UpdateBlogTaxonomyInput = z.infer<typeof updateBlogTaxonomySchema>;
export type BlogTaxonomyListQuery = z.infer<typeof blogTaxonomyListQuerySchema>;
export type ReplaceBlogPostRelationshipsInput = z.infer<typeof replaceBlogPostRelationshipsSchema>;
