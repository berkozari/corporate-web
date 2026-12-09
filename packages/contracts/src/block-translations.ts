import { z } from "zod";
import { blockIdParamsSchema } from "./block-api.js";
import { translationLocaleSchema } from "./page-translations.js";
import { pageBlockContentSchema } from "./page-blocks.js";

export const blockTranslationParamsSchema = blockIdParamsSchema.extend({
  locale: translationLocaleSchema,
});

export const blockTranslationInputSchema = pageBlockContentSchema;

export const blockTranslationSchema = z.strictObject({
  blockId: z.uuid(),
  locale: translationLocaleSchema,
  content: pageBlockContentSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const blockTranslationResponseSchema = z.strictObject({
  success: z.literal(true),
  data: blockTranslationSchema,
});

export const blockTranslationListResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.array(blockTranslationSchema).max(100),
});

export type BlockTranslationData = z.infer<typeof blockTranslationSchema>;
