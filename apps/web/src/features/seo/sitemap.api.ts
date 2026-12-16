import {
  publicPageSitemapResponseSchema,
  publicBlogListQuerySchema,
  publicJobOpeningListQuerySchema,
  type SiteLocale,
} from "@corporate-web/contracts";
import { siteApiOrigin } from "../site-configuration/services/public-site.api";
import { listPublicBlog } from "../blog/services/public-blog.api";
import { listJobs } from "../contact-career/services/public-career.api";
import type { LocalePaths } from "./seo";
const locales = ["en", "tr"] as const;
async function cmsGroups(): Promise<LocalePaths[]> {
  const response = await fetch(new URL("/api/v1/public/page-sitemap", siteApiOrigin()), {
    cache: "no-store",
    redirect: "error",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("CMS sitemap unavailable");
  return publicPageSitemapResponseSchema.parse(await response.json()).data.map((entry) => ({
    ...(entry.en ? { en: `/en/${entry.en}` } : {}),
    ...(entry.tr ? { tr: `/tr/${entry.tr}` } : {}),
  }));
}
function add(groups: Map<string, LocalePaths>, id: string, locale: SiteLocale, path: string) {
  const group = groups.get(id) ?? {};
  if (group[locale] && group[locale] !== path) throw new Error("Conflicting localized paths");
  group[locale] = path;
  groups.set(id, group);
}
async function blogGroups(): Promise<LocalePaths[]> {
  const groups = new Map<string, LocalePaths>();
  for (const locale of locales) {
    for (let page = 1; page <= 20; page++) {
      const result = await listPublicBlog(
        publicBlogListQuerySchema.parse({ locale, page, limit: 20 }),
      );
      for (const item of result.items) add(groups, item.id, locale, `/${locale}/blog/${item.slug}`);
      if (!result.hasNext) break;
      if (page === 20) throw new Error("Blog sitemap capacity exceeded");
    }
  }
  return [...groups.values()];
}
async function careerGroups(): Promise<LocalePaths[]> {
  const groups = new Map<string, LocalePaths>();
  for (const locale of locales) {
    for (let page = 1; page <= 10; page++) {
      const result = await listJobs(
        publicJobOpeningListQuerySchema.parse({ locale, page: String(page), limit: "50" }),
      );
      for (const job of result.data)
        add(groups, job.id, locale, `/${locale}/careers/openings/${job.slug}`);
      if (!result.meta.pagination.hasNextPage) break;
      if (page === 10) throw new Error("Career sitemap capacity exceeded");
    }
  }
  return [...groups.values()];
}
export async function sitemapGroups(): Promise<LocalePaths[]> {
  const [cms, blog, career] = await Promise.all([cmsGroups(), blogGroups(), careerGroups()]);
  return [
    { en: "/en", tr: "/tr" },
    { en: "/en/blog", tr: "/tr/blog" },
    { en: "/en/careers/openings", tr: "/tr/careers/openings" },
    ...cms,
    ...blog,
    ...career,
  ];
}
