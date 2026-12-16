import { PublicPageFrame, PublicPageTitle, PublicNotice } from "@/components/layout/public-content";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { rankedContentSearchQuerySchema, siteLocaleSchema } from "@corporate-web/contracts";
import { searchPublicContent } from "../../../../features/blog/services/public-blog.api";
import {
  DiscoveryLanguages,
  DiscoveryPagination,
} from "../../../../features/blog/components/PublicBlogComponents";
import {
  queryPath,
  resultPath,
  searchPath,
} from "../../../../features/blog/utils/public-blog-navigation";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: true } };
type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
export default async function SearchResults({ params, searchParams }: Props) {
  const { locale } = await params;
  const lang = siteLocaleSchema.safeParse(locale);
  if (!lang.success) notFound();
  const tr = lang.data === "tr",
    raw = await searchParams,
    path = searchPath(lang.data);
  const parsed = rankedContentSearchQuerySchema.safeParse({ ...raw, locale });
  const query = typeof raw.query === "string" ? raw.query.slice(0, 200) : "";
  const filters = parsed.success
    ? {
        query: parsed.data.query,
        kind: parsed.data.kind,
        categoryId: parsed.data.categoryId,
        tagId: parsed.data.tagId,
        limit: parsed.data.limit,
      }
    : { query };
  const data = parsed.success ? await searchPublicContent(parsed.data).catch(() => null) : null;
  return (
    <PublicPageFrame width="wide">
      <DiscoveryLanguages
        locale={lang.data}
        en={queryPath(searchPath("en"), filters)}
        tr={queryPath(searchPath("tr"), filters)}
      />
      <PublicPageTitle>{tr ? "Arama" : "Search"}</PublicPageTitle>
      <form action={path} method="get" className="site-filter-panel">
        <label className="flex flex-col gap-1">
          {tr ? "Arama metni" : "Search query"}
          <input
            className="rounded border p-2"
            name="query"
            defaultValue={query}
            minLength={2}
            maxLength={160}
            required
          />
        </label>
        <label className="flex flex-col gap-1">
          {tr ? "İçerik türü" : "Content type"}
          <select
            className="rounded border p-2"
            name="kind"
            defaultValue={parsed.success ? parsed.data.kind : "ALL"}
          >
            <option value="ALL">{tr ? "Tümü" : "All"}</option>
            <option
              value="PAGE"
              disabled={parsed.success && Boolean(parsed.data.categoryId || parsed.data.tagId)}
            >
              {tr ? "Sayfalar" : "Pages"}
            </option>
            <option value="BLOG">{tr ? "Blog yazıları" : "Blog posts"}</option>
          </select>
        </label>
        {parsed.success && parsed.data.categoryId && (
          <input type="hidden" name="categoryId" value={parsed.data.categoryId} />
        )}
        {parsed.success && parsed.data.tagId && (
          <input type="hidden" name="tagId" value={parsed.data.tagId} />
        )}
        <button className="rounded bg-primary px-4 py-2 text-primary-foreground" type="submit">
          {tr ? "Ara" : "Search"}
        </button>
      </form>
      {parsed.success && (parsed.data.categoryId || parsed.data.tagId) && (
        <Link
          className="underline"
          prefetch={false}
          href={queryPath(path, { query: parsed.data.query, kind: parsed.data.kind })}
        >
          {tr ? "Kategori/etiket filtrelerini temizle" : "Clear taxonomy filters"}
        </Link>
      )}
      {!parsed.success ? (
        <p>
          {Object.keys(raw).length
            ? tr
              ? "Geçerli bir arama metni ve filtre girin."
              : "Enter a valid query and filter."
            : tr
              ? "En az iki karakter girin."
              : "Enter at least two characters."}
        </p>
      ) : !data ? (
        <PublicNotice tone="error">
          {tr
            ? "Arama şu anda kullanılamıyor. Daha dar bir sorgu deneyin."
            : "Search is temporarily unavailable. Try a narrower query."}
        </PublicNotice>
      ) : (
        <>
          <div className="space-y-4">
            {data.items.length === 0 && (
              <PublicNotice>{tr ? "Sonuç bulunamadı." : "No results found."}</PublicNotice>
            )}
            {data.items.map((item) => (
              <article key={`${item.kind}-${item.id}`} className="site-content-card">
                <p className="text-sm text-muted-foreground">
                  {item.kind === "BLOG" ? "Blog" : tr ? "Sayfa" : "Page"}
                </p>
                <h2 className="text-xl font-semibold">
                  <Link className="underline" prefetch={false} href={resultPath(item)}>
                    {item.title}
                  </Link>
                </h2>
                <p>{item.snippet}</p>
              </article>
            ))}
          </div>
          <DiscoveryPagination
            locale={lang.data}
            path={path}
            query={filters}
            page={data.page}
            hasNext={data.hasNext}
          />
        </>
      )}
    </PublicPageFrame>
  );
}
