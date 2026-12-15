import { z } from "zod";
import { contentSearchInputSchema } from "./content-search.js";
import { siteLocaleSchema } from "./locales.js";

const integer = (max: number) =>
  z
    .union([
      z.number(),
      z
        .string()
        .regex(/^[0-9]{1,3}$/)
        .transform(Number),
    ])
    .pipe(z.number().int().min(1).max(max));
export const rankedContentSearchQuerySchema = contentSearchInputSchema
  .extend({
    kind: z.enum(["ALL", "PAGE", "BLOG"]).default("ALL"),
    categoryId: z.uuid().optional(),
    tagId: z.uuid().optional(),
    page: integer(20).default(1),
    limit: integer(20).default(10),
  })
  .refine(
    (query) => query.kind !== "PAGE" || (!query.categoryId && !query.tagId),
    "Taxonomy filters apply only to blog results",
  );
export const rankedContentSearchItemSchema = z.strictObject({
  kind: z.enum(["PAGE", "BLOG"]),
  id: z.uuid(),
  locale: siteLocaleSchema,
  slug: z.string().min(1).max(150),
  title: z.string().min(1).max(255),
  publishedAt: z.iso.datetime(),
  score: z.number().min(0).max(1),
  snippet: z.string().max(482),
});
export const rankedContentSearchResultSchema = z.strictObject({
  items: z.array(rankedContentSearchItemSchema).max(20),
  page: z.number().int().min(1).max(20),
  limit: z.number().int().min(1).max(20),
  hasNext: z.boolean(),
});
export const rankedContentSearchResponseSchema = z.strictObject({
  success: z.literal(true),
  data: rankedContentSearchResultSchema,
});
export type RankedContentSearchQuery = z.infer<typeof rankedContentSearchQuerySchema>;
export type RankedContentSearchItem = z.infer<typeof rankedContentSearchItemSchema>;
export type RankedContentSearchResult = z.infer<typeof rankedContentSearchResultSchema>;
