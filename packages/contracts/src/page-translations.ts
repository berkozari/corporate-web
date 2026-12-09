import { z } from "zod";
import { createPageSchema, pageIdSchema, pageSlugSchema, isReservedPageSlug } from "./pages.js";

export const translationLocaleSchema = z.literal("tr");

export const pageTranslationParamsSchema = z.strictObject({
  id: pageIdSchema,
  locale: translationLocaleSchema,
});

const body = z
  .string()
  .max(100000)
  .refine((value) => !value.includes(String.fromCharCode(0)));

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

export const pageTranslationInputSchema = z.strictObject({
  title: createPageSchema.shape.title,
  slug: pageSlugSchema.refine((slug) => !isReservedPageSlug(slug), {
    message: "Reserved page slug",
  }),
  body,
  seoTitle: seoText(255).nullable(),
  seoDescription: seoText(500).nullable(),
});

export const pageTranslationSchema = z.strictObject({
  pageId: pageIdSchema,
  locale: translationLocaleSchema,
  title: z.string().min(1).max(255),
  slug: pageSlugSchema,
  body: z.string().max(100000),
  seoTitle: z.string().max(255).nullable(),
  seoDescription: z.string().max(500).nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const pageTranslationResponseSchema = z.strictObject({
  success: z.literal(true),
  data: pageTranslationSchema,
});

export const pageTranslationListResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.array(pageTranslationSchema),
});

export type TranslationLocale = z.infer<typeof translationLocaleSchema>;

export type PageTranslationInput = z.infer<typeof pageTranslationInputSchema>;

export type PageTranslationData = z.infer<typeof pageTranslationSchema>;
