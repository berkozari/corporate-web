import { z } from "zod";
import {
  blockPageParamsSchema,
  blockIdParamsSchema,
  createPageBlockSchema,
  updatePageBlockSchema,
  pageBlockResponseSchema,
  pageBlockListResponseSchema,
  reorderPageBlocksSchema,
  type PageBlockContent,
} from "@corporate-web/contracts";
import { authenticatedRequest } from "@/services/api/authenticated-api";
import { pageKeys } from "./pages.api";

function base(pageId: string) {
  return `/admin/pages/${blockPageParamsSchema.parse({ pageId }).pageId}/blocks`;
}
function detailPath(pageId: string, blockId: string) {
  const ids = blockIdParamsSchema.parse({ pageId, blockId });
  return `${base(ids.pageId)}/${ids.blockId}`;
}
export const blockKeys = {
  list: (scope: string, pageId: string) => [...pageKeys.root(scope), "builder", pageId] as const,
};
export function listBlocks(pageId: string, signal: AbortSignal) {
  return authenticatedRequest(base(pageId), pageBlockListResponseSchema, { signal });
}
export function createBlock(pageId: string, content: PageBlockContent) {
  return authenticatedRequest(base(pageId), pageBlockResponseSchema, {
    method: "POST",
    data: createPageBlockSchema.parse(content),
  });
}
export function updateBlock(
  pageId: string,
  blockId: string,
  patch: z.input<typeof updatePageBlockSchema>,
) {
  return authenticatedRequest(detailPath(pageId, blockId), pageBlockResponseSchema, {
    method: "PATCH",
    data: updatePageBlockSchema.parse(patch),
  });
}
export function deleteBlock(pageId: string, blockId: string) {
  return authenticatedRequest(detailPath(pageId, blockId), z.undefined(), { method: "DELETE" });
}

export function reorderBlocks(pageId: string, order: z.input<typeof reorderPageBlocksSchema>) {
  return authenticatedRequest(`${base(pageId)}/order`, pageBlockListResponseSchema, {
    method: "PUT",
    data: reorderPageBlocksSchema.parse(order),
  });
}
