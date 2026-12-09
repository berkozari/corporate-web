import { z } from "zod";
import {
  blockPageParamsSchema,
  blockTranslationParamsSchema,
  blockTranslationInputSchema,
  blockTranslationResponseSchema,
  blockTranslationListResponseSchema,
  type PageBlockContent,
} from "@corporate-web/contracts";
import { authenticatedRequest } from "@/services/api/authenticated-api";
import { pageKeys } from "./pages.api";

export const blockTranslationKeys = {
  list: (scope: string, pageId: string) =>
    [...pageKeys.root(scope), "block-translations", pageId] as const,
};

function detail(pageId: string, blockId: string) {
  const ids = blockTranslationParamsSchema.parse({
    pageId,
    blockId,
    locale: "tr",
  });

  return `/admin/pages/${ids.pageId}/blocks/${ids.blockId}/translations/${ids.locale}`;
}

export function listBlockTranslations(pageId: string, signal: AbortSignal) {
  const ids = blockPageParamsSchema.parse({ pageId });

  return authenticatedRequest(
    `/admin/pages/${ids.pageId}/block-translations`,
    blockTranslationListResponseSchema,
    { signal },
  );
}

export function saveBlockTranslation(
  pageId: string,
  blockId: string,
  content: PageBlockContent,
  exists: boolean,
) {
  return authenticatedRequest(detail(pageId, blockId), blockTranslationResponseSchema, {
    method: exists ? "PUT" : "POST",
    data: blockTranslationInputSchema.parse(content),
  });
}

export function deleteBlockTranslation(pageId: string, blockId: string) {
  return authenticatedRequest(detail(pageId, blockId), z.undefined(), { method: "DELETE" });
}
