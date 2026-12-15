import { z } from "zod";
import { corporateContentSlugSchema } from "./corporate-content.js";
import { isBlogDocument, type BlogDocument } from "./blog-rich-text.js";

export const blogIdSchema = z.uuid();
export const blogSlugSchema = corporateContentSlugSchema;
export const blogTranslationLocaleSchema = z.literal("tr");
const withoutNull = (value: string) => !value.includes(String.fromCharCode(0));
const label = z.string().trim().min(1).max(255).refine(withoutNull);
const excerpt = z.string().max(500).refine(withoutNull);

// Strict editor grammar, shared by API input validation and renderers.
export const blogDocumentSchema = z.custom<BlogDocument>(isBlogDocument, {
  message: "Unsupported blog rich text document",
});

export const blogPostContentSchema = z.strictObject({
  title: label,
  slug: blogSlugSchema,
  excerpt: excerpt.default(""),
  body: blogDocumentSchema.default({ type: "doc", content: [] }),
  seoTitle: z.string().max(255).refine(withoutNull).nullable().default(null),
  seoDescription: excerpt.nullable().default(null),
});
export const createBlogPostSchema = blogPostContentSchema.extend({
  authorId: blogIdSchema,
  isFeatured: z.boolean().default(false),
});
export const blogPostTranslationInputSchema = blogPostContentSchema.extend({
  locale: blogTranslationLocaleSchema,
});

export const createBlogAuthorSchema = z.strictObject({
  displayName: z.string().trim().min(1).max(120).refine(withoutNull),
  slug: blogSlugSchema,
  userId: blogIdSchema.nullable().default(null),
  isActive: z.boolean().default(true),
});
const taxonomyContent = z.strictObject({
  name: label,
  slug: blogSlugSchema,
  description: excerpt.default(""),
});
export const createBlogCategorySchema = taxonomyContent;
export const createBlogTagSchema = taxonomyContent;
export const blogCategoryTranslationInputSchema = taxonomyContent.extend({
  locale: blogTranslationLocaleSchema,
});
export const blogTagTranslationInputSchema = taxonomyContent.extend({
  locale: blogTranslationLocaleSchema,
});

const uniqueIds = z
  .array(blogIdSchema)
  .max(100)
  .refine(
    (ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length,
    "Duplicate relationship ID",
  );
export const blogPostRelationshipsSchema = z.strictObject({
  categoryIds: uniqueIds,
  tagIds: uniqueIds,
});
export type CreateBlogPostInput = z.infer<typeof createBlogPostSchema>;
export type BlogPostTranslationInput = z.infer<typeof blogPostTranslationInputSchema>;
export type CreateBlogAuthorInput = z.infer<typeof createBlogAuthorSchema>;
export type CreateBlogCategoryInput = z.infer<typeof createBlogCategorySchema>;
export type CreateBlogTagInput = z.infer<typeof createBlogTagSchema>;
export type BlogCategoryTranslationInput = z.infer<typeof blogCategoryTranslationInputSchema>;
export type BlogTagTranslationInput = z.infer<typeof blogTagTranslationInputSchema>;
export type BlogPostRelationshipsInput = z.infer<typeof blogPostRelationshipsSchema>;
