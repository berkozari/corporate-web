import { z } from "zod";
import { pageStatusSchema } from "./pages.js";
import { pageBlockTypeSchema } from "./page-blocks.js";

export const readinessStateSchema = z.enum([
  "READY",
  "MISSING",
  "INVALID",
  "INCOMPLETE",
  "MEDIA_INVALID",
]);

export const blockReadinessSchema = z.strictObject({
  blockId: z.uuid(),
  type: pageBlockTypeSchema,
  position: z.number().int().nonnegative(),
  state: readinessStateSchema,
});

export const localeReadinessSchema = z.strictObject({
  page: readinessStateSchema,
  ready: z.boolean(),
  total: z.number().int().positive(),
  completed: z.number().int().nonnegative(),
  blocks: z.array(blockReadinessSchema).max(101),
});

export const publicationReadinessSchema = z.strictObject({
  pageId: z.uuid(),
  status: pageStatusSchema,
  canPublish: z.boolean(),
  blockLimitExceeded: z.boolean(),
  locales: z.strictObject({
    en: localeReadinessSchema,
    tr: localeReadinessSchema,
  }),
});

export const publicationReadinessResponseSchema = z.strictObject({
  success: z.literal(true),
  data: publicationReadinessSchema,
});

export type ReadinessState = z.infer<typeof readinessStateSchema>;
export type BlockReadiness = z.infer<typeof blockReadinessSchema>;
export type LocaleReadiness = z.infer<typeof localeReadinessSchema>;
export type PublicationReadinessData = z.infer<typeof publicationReadinessSchema>;

export function summarizeLocaleReadiness(
  page: ReadinessState,
  blocks: BlockReadiness[],
  limitExceeded = false,
): LocaleReadiness {
  const total = blocks.length + 1;
  const completed =
    Number(page === "READY") + blocks.filter((block) => block.state === "READY").length;

  return {
    page,
    blocks,
    total,
    completed,
    ready: !limitExceeded && completed === total,
  };
}
