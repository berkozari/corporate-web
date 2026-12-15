import { cache } from "react";
import {
  publicBlogParamsSchema,
  publicBlogListResponseSchema,
  publicBlogDetailResponseSchema,
  rankedContentSearchResponseSchema,
  type PublicBlogListQuery,
  type RankedContentSearchQuery,
} from "@corporate-web/contracts";
function origin() {
  const url = new URL(process.env.CMS_API_ORIGIN ?? "");
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error("Invalid CMS_API_ORIGIN");
  return url.origin;
}
async function get(path: string, query?: Record<string, string | number | undefined>) {
  const endpoint = new URL(path, origin());
  for (const [key, value] of Object.entries(query ?? {}))
    if (value !== undefined) endpoint.searchParams.set(key, String(value));
  const response = await fetch(endpoint, {
    cache: "no-store",
    redirect: "error",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(20000),
  });
  return response;
}
export const getPublicBlog = cache(async (locale: string, slug: string) => {
  const parsed = publicBlogParamsSchema.safeParse({ locale, slug });
  if (!parsed.success) return null;
  const response = await get(`/api/v1/public/blog/${parsed.data.locale}/${parsed.data.slug}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Blog API unavailable");
  const item = publicBlogDetailResponseSchema.parse(await response.json()).data;
  if (
    item.locale !== locale ||
    item.slug !== slug ||
    item.related.some((other) => other.locale !== locale || other.id === item.id)
  )
    throw new Error("Unexpected blog response");
  return item;
});
export async function listPublicBlog(query: PublicBlogListQuery) {
  const response = await get("/api/v1/public/blog", query);
  if (!response.ok) throw new Error("Blog API unavailable");
  const data = publicBlogListResponseSchema.parse(await response.json()).data;
  if (
    data.page !== query.page ||
    data.limit !== query.limit ||
    data.items.some((item) => item.locale !== query.locale)
  )
    throw new Error("Unexpected blog response");
  return data;
}
export async function searchPublicContent(query: RankedContentSearchQuery) {
  const response = await get("/api/v1/public/search", query);
  if (!response.ok) throw new Error("Search API unavailable");
  const data = rankedContentSearchResponseSchema.parse(await response.json()).data;
  if (
    data.page !== query.page ||
    data.limit !== query.limit ||
    data.items.some((item) => item.locale !== query.locale)
  )
    throw new Error("Unexpected search response");
  return data;
}
