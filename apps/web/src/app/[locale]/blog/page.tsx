import { PageAnalytics } from "@/features/analytics/Analytics";
import { PublicPageFrame, PublicPageTitle, PublicNotice } from "@/components/layout/public-content";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { publicBlogListQuerySchema, siteLocaleSchema } from "@corporate-web/contracts";
import { listPublicBlog } from "../../../features/blog/services/public-blog.api";
import {
  BlogCard,
  DiscoveryLanguages,
  DiscoveryPagination,
} from "../../../features/blog/components/PublicBlogComponents";
import {
  blogPath,
  queryPath,
  searchPath,
  siteUrl,
} from "../../../features/blog/utils/public-blog-navigation";
export const dynamic = "force-dynamic";
type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale } = await params;
  const parsed = siteLocaleSchema.safeParse(locale);
  if (!parsed.success) notFound();
  const q = await searchParams;
  return {
    title: "Blog",
    alternates: {
      canonical: siteUrl(blogPath(parsed.data)),
      languages: { en: siteUrl(blogPath("en")), tr: siteUrl(blogPath("tr")) },
    },
    ...(Object.keys(q).length ? { robots: { index: false, follow: true } } : {}),
  };
}
export default async function BlogList({ params, searchParams }: Props) {
  const { locale } = await params;
  const lang = siteLocaleSchema.safeParse(locale);
  if (!lang.success) notFound();
  const tr = lang.data === "tr";
  const raw = await searchParams;
  const parsed = publicBlogListQuerySchema.safeParse({
    ...raw,
    categoryId: raw.categoryId === "" ? undefined : raw.categoryId,
    tagId: raw.tagId === "" ? undefined : raw.tagId,
    locale,
  });
  const data = parsed.success ? await listPublicBlog(parsed.data).catch(() => null) : null;
  const filters = parsed.success
    ? { categoryId: parsed.data.categoryId, tagId: parsed.data.tagId, limit: parsed.data.limit }
    : {};
  const categories = new Map(
    data?.items.flatMap((card) => card.categories.map((item) => [item.id, item.name] as const)) ??
      [],
  );
  const tags = new Map(
    data?.items.flatMap((card) => card.tags.map((item) => [item.id, item.name] as const)) ?? [],
  );
  if (filters.categoryId && !categories.has(filters.categoryId))
    categories.set(filters.categoryId, tr ? "Seçili kategori" : "Selected category");
  if (filters.tagId && !tags.has(filters.tagId))
    tags.set(filters.tagId, tr ? "Seçili etiket" : "Selected tag");
  return (
    <PublicPageFrame width="wide">
      {data && <PageAnalytics locale={lang.data} category="BLOG_LIST" />}
      <DiscoveryLanguages
        locale={lang.data}
        en={queryPath(blogPath("en"), filters)}
        tr={queryPath(blogPath("tr"), filters)}
      />
      <PublicPageTitle>Blog</PublicPageTitle>
      <p className="site-lead">
        {tr ? "Yayınlanan yazıları keşfedin." : "Explore published articles."}
      </p>
      {data && (
        <form action={blogPath(lang.data)} method="get" className="site-filter-panel">
          <label className="flex flex-col gap-1">
            {tr ? "Kategori" : "Category"}
            <select
              name="categoryId"
              className="rounded border p-2"
              defaultValue={filters.categoryId ?? ""}
            >
              <option value="">{tr ? "Tümü" : "All"}</option>
              {[...categories].map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            {tr ? "Etiket" : "Tag"}
            <select name="tagId" className="rounded border p-2" defaultValue={filters.tagId ?? ""}>
              <option value="">{tr ? "Tümü" : "All"}</option>
              {[...tags].map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="rounded border px-4 py-2">
            {tr ? "Filtrele" : "Filter"}
          </button>
          <p className="text-sm text-muted-foreground">
            {tr
              ? "Seçenekler bu sayfadaki yazılardan alınır."
              : "Options are from articles on this page."}
          </p>
        </form>
      )}
      {parsed.success && (parsed.data.categoryId || parsed.data.tagId) && (
        <form action={searchPath(lang.data)} method="get" className="site-filter-panel">
          <input type="hidden" name="kind" value="BLOG" />
          {parsed.data.categoryId && (
            <input type="hidden" name="categoryId" value={parsed.data.categoryId} />
          )}
          {parsed.data.tagId && <input type="hidden" name="tagId" value={parsed.data.tagId} />}
          <label className="flex flex-col gap-1">
            {tr ? "Bu filtrelerle ara" : "Search within filters"}
            <input
              name="query"
              required
              minLength={2}
              maxLength={160}
              className="rounded border p-2"
            />
          </label>
          <button type="submit" className="rounded border px-4 py-2">
            {tr ? "Ara" : "Search"}
          </button>
        </form>
      )}
      {parsed.success && (parsed.data.categoryId || parsed.data.tagId) && (
        <p>
          <Link prefetch={false} className="underline" href={blogPath(lang.data)}>
            {tr ? "Filtreleri temizle" : "Clear filters"}
          </Link>
        </p>
      )}
      {!parsed.success ? (
        <PublicNotice tone="error">
          {tr ? "Geçersiz filtre veya sayfa." : "Invalid filter or page."}{" "}
          <Link href={blogPath(lang.data)}>{tr ? "Sıfırla" : "Reset"}</Link>
        </PublicNotice>
      ) : !data ? (
        <PublicNotice tone="error">
          {tr ? "Blog şu anda kullanılamıyor." : "Blog is temporarily unavailable."}
        </PublicNotice>
      ) : (
        <>
          {data.items.length ? (
            <div className="site-card-grid">
              {data.items.map((card) => (
                <BlogCard key={card.id} card={card} />
              ))}
            </div>
          ) : (
            <PublicNotice>{tr ? "Yazı bulunamadı." : "No articles found."}</PublicNotice>
          )}
          <DiscoveryPagination
            locale={lang.data}
            path={blogPath(lang.data)}
            query={filters}
            page={data.page}
            hasNext={data.hasNext}
          />
        </>
      )}
    </PublicPageFrame>
  );
}
