import { z } from "zod";
import { siteLocaleSchema } from "./locales.js";
import { pageTranslationInputSchema } from "./page-translations.js";
import { pageBlockContentSchema, pageBlockTypeSchema } from "./page-blocks.js";
import { revisionPublishSchema } from "./revision-content.js";
export const previewTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const previewIssueSchema = revisionPublishSchema.extend({
  locale: siteLocaleSchema,
  ttlSeconds: z.number().int().min(60).max(900),
});
export const previewRevokeParamsSchema = z.strictObject({ id: z.uuid(), tokenId: z.uuid() });
export const previewResolveSchema = z.strictObject({
  token: previewTokenSchema,
  locale: siteLocaleSchema,
});
export const previewIssueResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.strictObject({
    id: z.uuid(),
    token: previewTokenSchema,
    locale: siteLocaleSchema,
    expiresAt: z.iso.datetime(),
  }),
});
export const revisionPreviewSchema = z.strictObject({
  revisionId: z.uuid(),
  number: z.number().int().positive(),
  lockVersion: z.number().int().nonnegative(),
  locale: siteLocaleSchema,
  expiresAt: z.iso.datetime(),
  page: pageTranslationInputSchema,
  blocks: z
    .array(
      z.strictObject({
        id: z.uuid(),
        type: pageBlockTypeSchema,
        content: pageBlockContentSchema.nullable(),
      }),
    )
    .max(100),
});
export const revisionPreviewResponseSchema = z.strictObject({
  success: z.literal(true),
  data: revisionPreviewSchema,
});
export type RevisionPreview = z.infer<typeof revisionPreviewSchema>;
