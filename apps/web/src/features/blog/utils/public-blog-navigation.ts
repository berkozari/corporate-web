import type { SiteLocale, PublicBlogCard, RankedContentSearchItem } from "@corporate-web/contracts";
export const blogPath = (locale: SiteLocale, slug?: string) =>
  `/${locale}/blog${slug ? `/${encodeURIComponent(slug)}` : ""}`;
export const searchPath = (locale: SiteLocale) => `/${locale}/search/results`;
export const resultPath = (item: RankedContentSearchItem) =>
  item.kind === "BLOG"
    ? blogPath(item.locale, item.slug)
    : `/${item.locale}/${encodeURIComponent(item.slug)}`;
export function queryPath(path: string, query: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    if (key !== "locale" && value !== undefined) params.set(key, String(value));
  return params.size ? `${path}?${params}` : path;
}
export function blogImagePath(card: PublicBlogCard, id: string) {
  return `/api/public-blog-media/${card.locale}/${encodeURIComponent(card.slug)}/${encodeURIComponent(id)}`;
}
export function siteUrl(path: string) {
  const url = new URL(process.env.SITE_ORIGIN ?? "");
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error("Invalid SITE_ORIGIN");
  return new URL(path, url.origin).href;
}
