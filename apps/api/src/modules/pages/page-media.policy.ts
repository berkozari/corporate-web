import type { PageMediaData, UpdatePageMediaInput } from "@corporate-web/contracts";
export function pageMediaKeys(id: string) {
  const canonical = id.toLowerCase();
  return { coverMediaId: `page:${canonical}:cover`, ogMediaId: `page:${canonical}:og` } as const;
}
export function mergePageMedia(current: PageMediaData, patch: UpdatePageMediaInput): PageMediaData {
  return {
    coverMediaId: patch.coverMediaId === undefined ? current.coverMediaId : patch.coverMediaId,
    ogMediaId: patch.ogMediaId === undefined ? current.ogMediaId : patch.ogMediaId,
  };
}
