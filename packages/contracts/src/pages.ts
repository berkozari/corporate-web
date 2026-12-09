import { MAX_PAGE_SLUG_LENGTH, isReservedPageSlug } from "./page-slug.js";
export * from "./page-slug.js";
import { z } from "zod";
import { paginatedResponseSchema } from "./pagination.js";
const MAX_PAGE_BODY_LENGTH = 100_000;

const isPageSlug = (value: string): boolean =>
  value.length > 0 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.exec(value)?.[0] === value;

const withoutNull = (value: string): boolean => !value.includes(String.fromCharCode(0));
const title = z.string().trim().min(1).max(255).refine(withoutNull);
export const pageSlugSchema = z.string().max(MAX_PAGE_SLUG_LENGTH).refine(isPageSlug);
const body = z.string().max(MAX_PAGE_BODY_LENGTH).refine(withoutNull);
export const pageIdSchema = z.uuid();
const writablePageSlugSchema = pageSlugSchema.refine((slug) => !isReservedPageSlug(slug), {
  message: "Reserved page slug",
});
export const createPageSchema = z.strictObject({
  title,
  slug: writablePageSlugSchema,
  body: body.default(""),
});
export const updatePageSchema = z
  .strictObject({
    title: title.optional(),
    slug: writablePageSlugSchema.optional(),
    body: body.optional(),
  })
  .refine(
    (value) => value.title !== undefined || value.slug !== undefined || value.body !== undefined,
  );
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
export const pageListQuerySchema = z.strictObject({
  page: integer(10000).default(1),
  limit: integer(100).default(20),
  search: z.string().trim().min(1).max(100).refine(withoutNull).optional(),
  status: z.enum(["DRAFT", "PUBLISHED"]).optional(),
  sortBy: z.enum(["createdAt", "updatedAt", "title", "slug"]).default("updatedAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type CreatePageInput = z.infer<typeof createPageSchema>;
export type UpdatePageInput = z.infer<typeof updatePageSchema>;
export type PageListQuery = z.infer<typeof pageListQuerySchema>;

export const pageIdParamsSchema = z.strictObject({ id: pageIdSchema });
export const pageStatusSchema = z.enum(["DRAFT", "PUBLISHED"]);
export const pageSummarySchema = z.strictObject({
  id: pageIdSchema,
  title: z.string().min(1).max(255),
  slug: pageSlugSchema,
  status: pageStatusSchema,
  createdById: pageIdSchema.nullable(),
  updatedById: pageIdSchema.nullable(),
  publishedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const pageDetailSchema = pageSummarySchema.extend({
  body: z.string().max(MAX_PAGE_BODY_LENGTH),
  seoTitle: z.string().max(255).nullable(),
  seoDescription: z.string().max(500).nullable(),
});
export const pageListResponseSchema = paginatedResponseSchema(pageSummarySchema);
export const pageDetailResponseSchema = z.strictObject({
  success: z.literal(true),
  data: pageDetailSchema,
});
export type PageSummaryData = z.infer<typeof pageSummarySchema>;
export type PageDetailData = z.infer<typeof pageDetailSchema>;

export const pageSlugAvailabilityQuerySchema = z
  .strictObject({
    title: title.optional(),
    slug: pageSlugSchema.optional(),
    excludePageId: pageIdSchema.optional(),
  })
  .refine((query) => (query.title === undefined) !== (query.slug === undefined), {
    message: "Provide exactly one of title or slug",
  });
export const pageSlugAvailabilityResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.strictObject({
    slug: pageSlugSchema,
    available: z.boolean(),
    reason: z.enum(["AVAILABLE", "RESERVED", "TAKEN"]),
    suggestion: pageSlugSchema.nullable(),
  }),
});
export type PageSlugAvailabilityQuery = z.infer<typeof pageSlugAvailabilityQuerySchema>;
export type PageSlugAvailabilityData = z.infer<typeof pageSlugAvailabilityResponseSchema>["data"];

export const pagePublicationBodySchema = z.strictObject({}).optional();
export const publishedPageSchema = z.strictObject({
  title: z.string().min(1).max(255),
  slug: pageSlugSchema,
  body: z.string().max(MAX_PAGE_BODY_LENGTH),
  seoTitle: z.string().max(255).nullable(),
  seoDescription: z.string().max(500).nullable(),
  publishedAt: z.iso.datetime(),
});
export type PublishedPageData = z.infer<typeof publishedPageSchema>;

function seoText(max: number) {
  return z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine(
      (value) =>
        !Array.from(value).some((character) => {
          const code = character.charCodeAt(0);
          return code <= 31 || (code >= 127 && code <= 159);
        }),
    );
}
export const updatePageSeoSchema = z
  .strictObject({
    seoTitle: seoText(255).nullable().optional(),
    seoDescription: seoText(500).nullable().optional(),
  })
  .refine((value) => value.seoTitle !== undefined || value.seoDescription !== undefined);
export type UpdatePageSeoInput = z.infer<typeof updatePageSeoSchema>;

const pageImageId = z.uuid().refine((value) => value === value.toLowerCase() && value[14] === "4");
export const pageMediaSchema = z.strictObject({
  coverMediaId: pageImageId.nullable(),
  ogMediaId: pageImageId.nullable(),
});
export const updatePageMediaSchema = pageMediaSchema
  .partial()
  .refine((value) => value.coverMediaId !== undefined || value.ogMediaId !== undefined);
export const pageMediaResponseSchema = z.strictObject({
  success: z.literal(true),
  data: pageMediaSchema,
});
export type PageMediaData = z.infer<typeof pageMediaSchema>;
export type UpdatePageMediaInput = z.infer<typeof updatePageMediaSchema>;
