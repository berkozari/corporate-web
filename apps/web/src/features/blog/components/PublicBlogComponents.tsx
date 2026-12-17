import Link from "next/link";
import type { PublicBlogCard, SiteLocale } from "@corporate-web/contracts";
import { blogPath, blogImagePath, queryPath } from "../utils/public-blog-navigation";
export function BlogImage({
  card,
  id,
  alt,
  className,
  eager = false,
  avatar = false,
}: {
  card: PublicBlogCard;
  id: string;
  alt: string;
  className?: string;
  eager?: boolean;
  avatar?: boolean;
}) {
  // The backend delivers validated WebP images.
  // Direct delivery avoids Next.js optimizer caching after unpublish.
  return (
    // eslint-disable-next-line @next/next/no-img-element -- Preserve backend publication-aware image delivery.
    <img
      src={blogImagePath(card, id)}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      fetchPriority={eager ? "high" : undefined}
      width={avatar ? 40 : undefined}
      height={avatar ? 40 : undefined}
      decoding="async"
      className={className ?? "h-auto w-full rounded-lg object-contain"}
    />
  );
}
export function BlogTaxonomy({ card }: { card: PublicBlogCard }) {
  return (
    <div className="flex flex-wrap gap-2 text-sm">
      {card.categories.map((item) => (
        <Link
          key={`category-${item.id}`}
          prefetch={false}
          className="rounded border px-2 py-1"
          href={queryPath(blogPath(card.locale), { categoryId: item.id })}
        >
          {item.name}
        </Link>
      ))}
      {card.tags.map((item) => (
        <Link
          key={`tag-${item.id}`}
          prefetch={false}
          className="rounded border px-2 py-1"
          href={queryPath(blogPath(card.locale), { tagId: item.id })}
        >
          #{item.name}
        </Link>
      ))}
    </div>
  );
}
export function BlogByline({ card }: { card: PublicBlogCard }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      {card.author.photoMediaId && (
        <BlogImage
          card={card}
          id={card.author.photoMediaId}
          alt=""
          avatar
          className="size-10 rounded-full object-cover"
        />
      )}
      <span>{card.author.displayName}</span>
      <time dateTime={card.publishedAt}>
        {new Intl.DateTimeFormat(card.locale, { dateStyle: "medium", timeZone: "UTC" }).format(
          new Date(card.publishedAt),
        )}
      </time>
    </div>
  );
}
export function BlogCard({ card }: { card: PublicBlogCard }) {
  return (
    <article className="space-y-3 rounded-lg border p-4">
      {card.coverMediaId && <BlogImage card={card} id={card.coverMediaId} alt={card.title} />}
      <h2 className="text-xl font-semibold">
        <Link prefetch={false} className="underline" href={blogPath(card.locale, card.slug)}>
          {card.title}
        </Link>
      </h2>
      <BlogByline card={card} />
      {card.isFeatured && (
        <p className="text-sm font-medium">{card.locale === "tr" ? "Öne çıkan" : "Featured"}</p>
      )}
      <p>{card.excerpt}</p>
      <BlogTaxonomy card={card} />
    </article>
  );
}
export function DiscoveryLanguages({
  en,
  tr,
  locale,
}: {
  en: string;
  tr: string;
  locale: SiteLocale;
}) {
  return (
    <nav className="flex justify-end gap-3" aria-label={locale === "tr" ? "Dil" : "Language"}>
      <Link
        prefetch={false}
        href={en}
        hrefLang="en"
        lang="en"
        aria-current={locale === "en" ? "page" : undefined}
      >
        English
      </Link>
      <Link
        prefetch={false}
        href={tr}
        hrefLang="tr"
        lang="tr"
        aria-current={locale === "tr" ? "page" : undefined}
      >
        Türkçe
      </Link>
    </nav>
  );
}
export function DiscoveryPagination({
  locale,
  path,
  query,
  page,
  hasNext,
}: {
  locale: SiteLocale;
  path: string;
  query: Record<string, string | number | undefined>;
  page: number;
  hasNext: boolean;
}) {
  return (
    <nav
      className="flex items-center gap-4"
      aria-label={locale === "tr" ? "Sayfalama" : "Pagination"}
    >
      {page > 1 && (
        <Link prefetch={false} href={queryPath(path, { ...query, page: page - 1 })}>
          {locale === "tr" ? "Önceki" : "Previous"}
        </Link>
      )}
      <span>
        {locale === "tr" ? "Sayfa" : "Page"} {page}
      </span>
      {hasNext && page < 20 && (
        <Link prefetch={false} href={queryPath(path, { ...query, page: page + 1 })}>
          {locale === "tr" ? "Sonraki" : "Next"}
        </Link>
      )}
    </nav>
  );
}
