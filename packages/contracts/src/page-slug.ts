export const MAX_PAGE_SLUG_LENGTH = 150;
export const MAX_PAGE_SLUG_ALTERNATIVES = 20;
export const RESERVED_PAGE_SLUGS = Object.freeze([
  "admin",
  "api",
  "auth",
  "assets",
  "static",
  "health",
  "login",
  "logout",
  "dashboard",
  "settings",
  "media",
  "blog",
  "careers",
] as const);
const reserved = new Set<string>(RESERVED_PAGE_SLUGS);

export function isReservedPageSlug(slug: string): boolean {
  return reserved.has(slug);
}

export function slugifyPageTitle(title: string): string {
  return (
    title
      .normalize("NFKD")
      .toLowerCase()
      .replace(/\p{M}/gu, "")
      .replace(/ı/g, "i")
      .replace(/ß/g, "ss")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, MAX_PAGE_SLUG_LENGTH)
      .replace(/-+$/g, "") || "page"
  );
}

// The input is a validated canonical slug, not arbitrary user text.
export function pageSlugCandidates(base: string): string[] {
  const candidates = new Set([base]);
  for (let index = 2; candidates.size <= MAX_PAGE_SLUG_ALTERNATIVES; index++) {
    const suffix = `-${index}`;
    candidates.add(
      base.slice(0, MAX_PAGE_SLUG_LENGTH - suffix.length).replace(/-+$/g, "") + suffix,
    );
  }
  return [...candidates];
}
