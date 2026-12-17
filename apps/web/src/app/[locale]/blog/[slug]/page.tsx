import { PageAnalytics } from "@/features/analytics/Analytics";
import { PublicPageFrame, PublicPageTitle } from "@/components/layout/public-content";
import type { Metadata } from "next";
import { JsonLd } from "@/features/seo/JsonLd";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicBlog } from "../../../../features/blog/services/public-blog.api";
import {
  BlogByline,
  BlogCard,
  BlogImage,
  BlogTaxonomy,
  DiscoveryLanguages,
} from "../../../../features/blog/components/PublicBlogComponents";
import { BlogRichText } from "../../../../features/blog/components/BlogRichText";
import { blogPath, siteUrl } from "../../../../features/blog/utils/public-blog-navigation";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ locale: string; slug: string }> };
async function resolve(params: Props["params"]) {
  const { locale, slug } = await params;
  const item = await getPublicBlog(locale, slug);
  if (!item) notFound();
  return item;
}
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const item = await resolve(params);
  const canonical = siteUrl(blogPath(item.locale, item.slug));
  const title = item.seoTitle?.trim() || item.title,
    description = item.seoDescription?.trim() || item.excerpt;
  return {
    title: { absolute: title },
    description,
    alternates: {
      canonical,
      languages: {
        en: siteUrl(blogPath("en", item.alternates.en)),
        tr: siteUrl(blogPath("tr", item.alternates.tr)),
        "x-default": siteUrl(blogPath("en", item.alternates.en)),
      },
    },
    openGraph: {
      type: "article",
      title,
      description,
      url: canonical,
      publishedTime: item.publishedAt,
      authors: [item.author.displayName],
      locale: item.locale === "tr" ? "tr_TR" : "en_US",
    },
  };
}
export default async function BlogDetail({ params }: Props) {
  const item = await resolve(params);
  const tr = item.locale === "tr";
  return (
    <PublicPageFrame width="reading">
      <PageAnalytics locale={item.locale} category="BLOG_DETAIL" slug={item.slug} />
      <DiscoveryLanguages
        locale={item.locale}
        en={blogPath("en", item.alternates.en)}
        tr={blogPath("tr", item.alternates.tr)}
      />
      <Link prefetch={false} className="underline" href={blogPath(item.locale)}>
        {tr ? "Tüm yazılar" : "All articles"}
      </Link>
      <article className="site-article">
        <JsonLd
          value={{
            "@context": "https://schema.org",
            "@type": "BlogPosting",
            headline: item.title,
            description: item.excerpt,
            datePublished: item.publishedAt,
            author: { "@type": "Person", name: item.author.displayName },
            url: siteUrl(blogPath(item.locale, item.slug)),
            inLanguage: item.locale,
          }}
        />
        <PublicPageTitle>{item.title}</PublicPageTitle>
        <BlogByline card={item} />
        {item.coverMediaId && (
          <BlogImage card={item} id={item.coverMediaId} alt={item.title} eager />
        )}
        <p className="site-lead">{item.excerpt}</p>
        <div className="site-rich-content">
          <BlogRichText document={item.body} />
        </div>
        <BlogTaxonomy card={item} />
      </article>
      {item.related.length > 0 && (
        <section className="space-y-4">
          <h2 className="site-heading">{tr ? "İlgili yazılar" : "Related articles"}</h2>
          <div className="site-card-grid">
            {item.related.map((card) => (
              <BlogCard key={card.id} card={card} />
            ))}
          </div>
        </section>
      )}
    </PublicPageFrame>
  );
}
