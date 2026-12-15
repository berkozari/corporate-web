import { z } from "zod";
import {
  blogIdSchema,
  blogSlugSchema,
  blogPostContentSchema,
  createBlogCategorySchema,
} from "./blog-content.js";

export const blogSourceHashSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const blogRevisionStateSchema = z.enum(["IN_REVIEW", "APPROVED", "PUBLISHED", "WITHDRAWN"]);
const version = z.number().int().min(0).max(2147483647);
const expectedRevision = { revisionId: blogIdSchema, expectedVersion: version };
export const blogPublicationCommandSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("submit"), expectedSourceHash: blogSourceHashSchema }),
  z.strictObject({ action: z.literal("approve"), ...expectedRevision }),
  z.strictObject({ action: z.literal("withdraw"), ...expectedRevision }),
  z.strictObject({ action: z.literal("publish"), ...expectedRevision }),
  z.strictObject({ action: z.literal("unpublish"), ...expectedRevision }),
]);
const localized = blogPostContentSchema.extend({
  excerpt: blogPostContentSchema.shape.excerpt.unwrap(),
  body: blogPostContentSchema.shape.body.unwrap(),
  seoTitle: blogPostContentSchema.shape.seoTitle.unwrap(),
  seoDescription: blogPostContentSchema.shape.seoDescription.unwrap(),
});
const taxonomyContent = createBlogCategorySchema.extend({
  description: createBlogCategorySchema.shape.description.unwrap(),
});
const taxonomy = z.strictObject({ id: blogIdSchema, en: taxonomyContent, tr: taxonomyContent });
export const blogPublicationSnapshotSchema = z.strictObject({
  schemaVersion: z.literal(1),
  en: localized,
  tr: localized,
  author: z.strictObject({
    id: blogIdSchema,
    displayName: z.string().trim().min(1).max(120),
    slug: blogSlugSchema,
    isActive: z.literal(true),
    photoMediaId: z.uuidv4().nullable(),
  }),
  coverMediaId: z.uuidv4().nullable(),
  isFeatured: z.boolean(),
  categories: z.array(taxonomy).max(100),
  tags: z.array(taxonomy).max(100),
});
export const blogRevisionSummarySchema = z.strictObject({
  id: blogIdSchema,
  number: z.number().int().positive(),
  state: blogRevisionStateSchema,
  version,
  sourceHash: blogSourceHashSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  publishedAt: z.iso.datetime().nullable(),
  retiredAt: z.iso.datetime().nullable(),
  createdById: blogIdSchema,
  approvedById: blogIdSchema.nullable(),
  publishedById: blogIdSchema.nullable(),
  withdrawnById: blogIdSchema.nullable(),
  retiredById: blogIdSchema.nullable(),
});
export const blogPublicationStatusSchema = z.strictObject({
  sourceHash: blogSourceHashSchema,
  blockers: z.array(z.string()).max(10),
  working: blogRevisionSummarySchema.extend({ snapshot: blogPublicationSnapshotSchema }).nullable(),
  live: blogRevisionSummarySchema.nullable(),
  history: z.array(blogRevisionSummarySchema).max(20),
});
export const blogPublicationResponseSchema = z.strictObject({
  success: z.literal(true),
  data: blogPublicationStatusSchema,
});
export type BlogPublicationCommand = z.infer<typeof blogPublicationCommandSchema>;
export type BlogPublicationSnapshot = z.infer<typeof blogPublicationSnapshotSchema>;
export type BlogPublicationStatus = z.infer<typeof blogPublicationStatusSchema>;
