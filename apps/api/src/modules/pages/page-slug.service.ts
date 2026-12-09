import {
  isReservedPageSlug,
  pageSlugCandidates,
  slugifyPageTitle,
  type PageSlugAvailabilityData,
  type PageSlugAvailabilityQuery,
} from "@corporate-web/contracts";

export type FindTakenSlugs = (
  candidates: string[],
  excludePageId: string | undefined,
) => Promise<string[]>;

export async function getPageSlugAvailability(
  query: PageSlugAvailabilityQuery,
  findTakenSlugs: FindTakenSlugs,
): Promise<PageSlugAvailabilityData> {
  const slug = query.slug ?? slugifyPageTitle(query.title ?? "");
  const candidates = pageSlugCandidates(slug);
  const taken = new Set(await findTakenSlugs(candidates, query.excludePageId));
  const reserved = isReservedPageSlug(slug);
  const available = !reserved && !taken.has(slug);
  return {
    slug,
    available,
    reason: available ? "AVAILABLE" : reserved ? "RESERVED" : "TAKEN",
    suggestion:
      candidates.find((candidate) => !isReservedPageSlug(candidate) && !taken.has(candidate)) ??
      null,
  };
}
