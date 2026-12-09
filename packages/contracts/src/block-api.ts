import { z } from "zod";
import { pageBlockContentSchema, type PageBlockContent } from "./page-blocks.js";

const uuid = z.uuid().transform((value) => value.toLowerCase());
export const blockPageParamsSchema = z.strictObject({ pageId: uuid });
export const blockIdParamsSchema = z.strictObject({ pageId: uuid, blockId: uuid });
export const createPageBlockSchema = pageBlockContentSchema;
export const updatePageBlockSchema = z
  .strictObject({ content: pageBlockContentSchema.optional(), isEnabled: z.boolean().optional() })
  .refine((value) => value.content !== undefined || value.isEnabled !== undefined);
const ids = z
  .array(uuid)
  .max(100)
  .refine((value) => new Set(value).size === value.length, "Duplicate block IDs");
export const reorderPageBlocksSchema = z
  .strictObject({ expectedBlockIds: ids, blockIds: ids })
  .refine(
    ({ expectedBlockIds, blockIds }) =>
      expectedBlockIds.length === blockIds.length &&
      blockIds.every((id) => expectedBlockIds.includes(id)),
    "Expected and requested orders must contain identical IDs",
  );
export type ReorderPageBlocksInput = z.infer<typeof reorderPageBlocksSchema>;
export const pageBlockDataSchema = z.strictObject({
  id: z.uuid(),
  pageId: z.uuid(),
  position: z.number().int().nonnegative(),
  isEnabled: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  content: pageBlockContentSchema,
});
export type PageBlockDataResponse = z.infer<typeof pageBlockDataSchema>;
export const pageBlockResponseSchema = z.strictObject({
  success: z.literal(true),
  data: pageBlockDataSchema,
});
export const pageBlockListResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.array(pageBlockDataSchema).max(100),
});

// Distinct asset IDs used by a block, shared by persistence and publication.
export function getBlockMediaIds(content: PageBlockContent): string[] {
  switch (content.type) {
    case "HERO":
    case "IMAGE":
      return content.data.mediaId === null ? [] : [content.data.mediaId];
    case "GALLERY":
      return [...new Set(content.data.images.map((item) => item.mediaId))];
    case "FEATURES":
      return [
        ...new Set(
          content.data.items.flatMap((item) => (item.mediaId === null ? [] : [item.mediaId])),
        ),
      ];
    default:
      return [];
  }
}
