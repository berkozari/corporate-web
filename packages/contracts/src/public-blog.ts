import { z } from "zod";
import { blogIdSchema, blogSlugSchema, blogDocumentSchema } from "./blog-content.js";
import { siteLocaleSchema } from "./locales.js";

const integer = z
  .union([
    z.number(),
    z
      .string()
      .regex(/^[0-9]{1,2}$/)
      .transform(Number),
  ])
  .pipe(z.number().int().min(1).max(20));
export const publicBlogListQuerySchema = z.strictObject({
  locale: siteLocaleSchema,
  page: integer.default(1),
  limit: integer.default(10),
  categoryId: blogIdSchema.optional(),
  tagId: blogIdSchema.optional(),
});
export const publicBlogParamsSchema = z.strictObject({
  locale: siteLocaleSchema,
  slug: blogSlugSchema,
});
export const publicBlogMediaParamsSchema = publicBlogParamsSchema.extend({ mediaId: z.uuidv4() });
const taxonomy = z.strictObject({
  id: blogIdSchema,
  name: z.string().min(1).max(255),
  slug: blogSlugSchema,
});
export const publicBlogCardSchema = z.strictObject({
  id: blogIdSchema,
  locale: siteLocaleSchema,
  slug: blogSlugSchema,
  title: z.string().min(1).max(255),
  excerpt: z.string().max(500),
  publishedAt: z.iso.datetime(),
  isFeatured: z.boolean(),
  coverMediaId: z.uuidv4().nullable(),
  author: z.strictObject({
    displayName: z.string().min(1).max(120),
    slug: blogSlugSchema,
    photoMediaId: z.uuidv4().nullable(),
  }),
  categories: z.array(taxonomy).max(100),
  tags: z.array(taxonomy).max(100),
});
export const publicBlogDetailSchema = publicBlogCardSchema.extend({
  body: blogDocumentSchema,
  seoTitle: z.string().max(255).nullable(),
  seoDescription: z.string().max(500).nullable(),
  alternates: z.strictObject({ en: blogSlugSchema, tr: blogSlugSchema }),
  related: z.array(publicBlogCardSchema).max(3),
});
export const publicBlogListResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.strictObject({
    items: z.array(publicBlogCardSchema).max(20),
    page: z.number().int().min(1).max(20),
    limit: z.number().int().min(1).max(20),
    hasNext: z.boolean(),
  }),
});
export const publicBlogDetailResponseSchema = z.strictObject({
  success: z.literal(true),
  data: publicBlogDetailSchema,
});
export type PublicBlogCard = z.infer<typeof publicBlogCardSchema>;
export type PublicBlogDetail = z.infer<typeof publicBlogDetailSchema>;
export type PublicBlogListQuery = z.infer<typeof publicBlogListQuerySchema>;
