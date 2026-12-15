import { z } from "zod";
import {
  blogIdSchema,
  createBlogPostSchema,
  createBlogAuthorSchema,
  blogPostTranslationInputSchema,
} from "./blog-content.js";
import { paginatedResponseSchema } from "./pagination.js";

const post = createBlogPostSchema.shape;
const postFields = z.strictObject({
  title: post.title,
  slug: post.slug,
  excerpt: post.excerpt.unwrap(),
  body: post.body.unwrap(),
  seoTitle: post.seoTitle.unwrap(),
  seoDescription: post.seoDescription.unwrap(),
  authorId: post.authorId,
  isFeatured: post.isFeatured.unwrap(),
});
const author = createBlogAuthorSchema.shape;
const authorFields = z.strictObject({
  displayName: author.displayName,
  slug: author.slug,
  userId: author.userId.unwrap(),
  isActive: author.isActive.unwrap(),
});
export const updateBlogPostSchema = postFields
  .partial()
  .refine((value) => Object.keys(value).length > 0);
export const updateBlogAuthorSchema = authorFields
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
const flag = z.enum(["true", "false"]).transform((value) => value === "true");
const list = {
  page: integer(10000).default(1),
  limit: integer(100).default(20),
  search: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .refine((value) => !value.includes("\0"))
    .optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
};
export const blogPostListQuerySchema = z.strictObject({
  ...list,
  authorId: blogIdSchema.optional(),
  categoryId: blogIdSchema.optional(),
  tagId: blogIdSchema.optional(),
  isFeatured: flag.optional(),
  sortBy: z.enum(["title", "slug", "createdAt", "updatedAt"]).default("updatedAt"),
});
export const blogAuthorListQuerySchema = z.strictObject({
  ...list,
  isActive: flag.optional(),
  sortBy: z.enum(["displayName", "slug", "createdAt", "updatedAt"]).default("createdAt"),
});
export const blogIdParamsSchema = z.strictObject({ id: blogIdSchema });
export const blogTranslationParamsSchema = blogIdParamsSchema.extend({ locale: z.literal("tr") });
export const blogPostMediaSchema = z.strictObject({ coverMediaId: z.uuidv4().nullable() });
export const blogAuthorMediaSchema = z.strictObject({ photoMediaId: z.uuidv4().nullable() });
const timestamps = { createdAt: z.iso.datetime(), updatedAt: z.iso.datetime() };
export const blogPostDetailSchema = postFields.extend({ id: blogIdSchema, ...timestamps });
export const blogPostSummarySchema = blogPostDetailSchema.omit({
  body: true,
  seoTitle: true,
  seoDescription: true,
});
export const blogAuthorDetailSchema = authorFields.extend({ id: blogIdSchema, ...timestamps });
export const blogPostTranslationSchema = blogPostTranslationInputSchema.extend({
  excerpt: postFields.shape.excerpt,
  body: postFields.shape.body,
  seoTitle: postFields.shape.seoTitle,
  seoDescription: postFields.shape.seoDescription,
  postId: blogIdSchema,
  ...timestamps,
});
const success = <T extends z.ZodType>(data: T) =>
  z.strictObject({ success: z.literal(true), data });
export const blogPostListResponseSchema = paginatedResponseSchema(blogPostSummarySchema);
export const blogAuthorListResponseSchema = paginatedResponseSchema(blogAuthorDetailSchema);
export const blogPostDetailResponseSchema = success(blogPostDetailSchema);
export const blogAuthorDetailResponseSchema = success(blogAuthorDetailSchema);
export const blogPostTranslationResponseSchema = success(blogPostTranslationSchema);
export const blogPostTranslationListResponseSchema = success(z.array(blogPostTranslationSchema));
export const blogPostMediaResponseSchema = success(blogPostMediaSchema);
export const blogAuthorMediaResponseSchema = success(blogAuthorMediaSchema);
export type UpdateBlogPostInput = z.infer<typeof updateBlogPostSchema>;
export type UpdateBlogAuthorInput = z.infer<typeof updateBlogAuthorSchema>;
export type BlogPostListQuery = z.infer<typeof blogPostListQuerySchema>;
export type BlogAuthorListQuery = z.infer<typeof blogAuthorListQuerySchema>;
