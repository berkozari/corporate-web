import type { Metadata } from "next";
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
    <main className="mx-auto max-w-4xl space-y-8 px-6 py-10">
      <DiscoveryLanguages
        locale={item.locale}
        en={blogPath("en", item.alternates.en)}
        tr={blogPath("tr", item.alternates.tr)}
      />
      <Link prefetch={false} className="underline" href={blogPath(item.locale)}>
        {tr ? "Tüm yazılar" : "All articles"}
      </Link>
      <article className="space-y-6">
        <h1 className="text-4xl font-bold">{item.title}</h1>
        <BlogByline card={item} />
        {item.coverMediaId && <BlogImage card={item} id={item.coverMediaId} alt={item.title} />}
        <p className="text-lg">{item.excerpt}</p>
        <BlogRichText document={item.body} />
        <BlogTaxonomy card={item} />
      </article>
      {item.related.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-2xl font-semibold">{tr ? "İlgili yazılar" : "Related articles"}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {item.related.map((card) => (
              <BlogCard key={card.id} card={card} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
