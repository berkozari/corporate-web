import { z } from "zod";
import { siteLocaleSchema } from "./locales.js";
import { pageSlugSchema, publishedPageSchema, isReservedPageSlug } from "./pages.js";
import { pageBlockContentSchema } from "./page-blocks.js";

export const publicPageSlugSchema = pageSlugSchema.refine((slug) => !isReservedPageSlug(slug));

export const publicPageParamsSchema = z.strictObject({
  locale: siteLocaleSchema,
  slug: publicPageSlugSchema,
});

export const publicPageVariantSchema = publishedPageSchema.extend({
  locale: siteLocaleSchema,
  blocks: z.array(pageBlockContentSchema).max(100),
});

export const publicPageAlternatesSchema = z.strictObject({
  en: publicPageSlugSchema.nullable(),
  tr: publicPageSlugSchema.nullable(),
});

export const publicPageSchema = publicPageVariantSchema.extend({
  alternates: publicPageAlternatesSchema,
});

export const publicPageResponseSchema = z.strictObject({
  success: z.literal(true),
  data: publicPageSchema,
});

export type PublicPageVariant = z.infer<typeof publicPageVariantSchema>;

export type PublicPageData = z.infer<typeof publicPageSchema>;
