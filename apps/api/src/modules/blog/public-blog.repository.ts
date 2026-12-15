import {
  publicBlogListQuerySchema,
  publicBlogParamsSchema,
  type PublicBlogCard,
  type PublicBlogDetail,
  type SiteLocale,
} from "@corporate-web/contracts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { checkBlogSnapshot, hashBlogSource } from "./blog-publication-policy.js";

const include = {
  revision: {
    include: {
      liveLocales: { select: { locale: true, slug: true, publishedAt: true, revisionId: true } },
    },
  },
} satisfies Prisma.BlogPublishedLocaleInclude;
type Row = Prisma.BlogPublishedLocaleGetPayload<{ include: typeof include }>;
function resolve(row: Row, locale: SiteLocale) {
  const rev = row.revision;
  if (
    row.locale !== locale ||
    rev.state !== "PUBLISHED" ||
    rev.retiredAt ||
    !rev.publishedAt ||
    rev.postId !== row.postId ||
    row.revisionId !== rev.id
  )
    return null;
  const { snapshot } = checkBlogSnapshot(rev.snapshot);
  if (
    !snapshot ||
    hashBlogSource(snapshot) !== rev.sourceHash ||
    row.slug !== snapshot[locale].slug ||
    rev.liveLocales.length !== 2
  )
    return null;
  const publishedAt = rev.publishedAt.toISOString();
  if (
    !["en", "tr"].every((lang) =>
      rev.liveLocales.some(
        (entry) =>
          entry.locale === lang &&
          entry.revisionId === rev.id &&
          entry.slug === snapshot[lang as SiteLocale].slug &&
          entry.publishedAt.toISOString() === publishedAt,
      ),
    )
  )
    return null;
  const selected = snapshot[locale];
  const card: PublicBlogCard = {
    id: row.postId,
    locale,
    slug: selected.slug,
    title: selected.title,
    excerpt: selected.excerpt,
    publishedAt,
    isFeatured: snapshot.isFeatured,
    coverMediaId: snapshot.coverMediaId,
    author: {
      displayName: snapshot.author.displayName,
      slug: snapshot.author.slug,
      photoMediaId: snapshot.author.photoMediaId,
    },
    categories: snapshot.categories.map((item) => ({
      id: item.id,
      name: item[locale].name,
      slug: item[locale].slug,
    })),
    tags: snapshot.tags.map((item) => ({
      id: item.id,
      name: item[locale].name,
      slug: item[locale].slug,
    })),
  };
  return { card, snapshot, revisionId: rev.id };
}
async function find(tx: Prisma.TransactionClient, locale: SiteLocale, slug: string) {
  const row = await tx.blogPublishedLocale.findUnique({
    where: { locale_slug: { locale, slug } },
    include,
  });
  return row && resolve(row, locale);
}
async function cards(tx: Prisma.TransactionClient, locale: SiteLocale, ids: string[]) {
  const rows = await tx.blogPublishedLocale.findMany({
    where: { locale, postId: { in: ids } },
    include,
  });
  const byId = new Map(rows.map((row) => [row.postId, row]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    const item = row && resolve(row, locale);
    return item ? [item.card] : [];
  });
}
export class PublicBlogRepository {
  constructor(private readonly db: PrismaClient) {}
  async list(input: unknown) {
    const { locale, page, limit, categoryId, tagId } = publicBlogListQuerySchema.parse(input);
    const category = categoryId?.toLowerCase() ?? null,
      tag = tagId?.toLowerCase() ?? null;
    return this.db.$transaction(
      async (tx) => {
        const ids = await tx.$queryRaw<{ post_id: string }[]>`
        SELECT p.post_id FROM blog_published_locales p JOIN blog_revisions r ON r.id = p.revision_id AND r.post_id = p.post_id
        WHERE p.locale = ${locale} AND r.state = 'PUBLISHED' AND r.retired_at IS NULL
        AND (${category}::text IS NULL OR r.snapshot->'categories' @> jsonb_build_array(jsonb_build_object('id', ${category}::text)))
        AND (${tag}::text IS NULL OR r.snapshot->'tags' @> jsonb_build_array(jsonb_build_object('id', ${tag}::text)))
        ORDER BY p.published_at DESC, p.post_id ASC LIMIT 1001`;
        const offset = (page - 1) * limit;
        const matches: PublicBlogCard[] = [];
        for (let i = 0; i < Math.min(ids.length, 1000); i += 25) {
          const batch = await cards(
            tx,
            locale,
            ids.slice(i, Math.min(i + 25, 1000)).map((id) => id.post_id),
          );
          matches.push(
            ...batch.filter(
              (item) =>
                (!category || item.categories.some((c) => c.id === category)) &&
                (!tag || item.tags.some((t) => t.id === tag)),
            ),
          );
          if (matches.length > offset + limit)
            return {
              items: matches.slice(offset, offset + limit),
              page,
              limit,
              hasNext: page < 20,
            };
        }
        if (ids.length > 1000)
          throw new AppError("Blog scan limit exceeded", 503, "BLOG_SCAN_LIMIT");
        return { items: matches.slice(offset, offset + limit), page, limit, hasNext: false };
      },
      { isolationLevel: "RepeatableRead", timeout: 15000 },
    );
  }
  async detail(input: unknown): Promise<PublicBlogDetail | null> {
    const { locale, slug } = publicBlogParamsSchema.parse(input);
    return this.db.$transaction(
      async (tx) => {
        const selected = await find(tx, locale, slug);
        if (!selected) return null;
        const { card, snapshot } = selected;
        const categoryIds = card.categories.map((item) => item.id),
          tagIds = card.tags.map((item) => item.id);
        const ids = await tx.$queryRaw<{ post_id: string }[]>`
        SELECT p.post_id FROM blog_published_locales p JOIN blog_revisions r ON r.id = p.revision_id AND r.post_id = p.post_id
        WHERE p.locale = ${locale} AND p.post_id <> ${card.id}::uuid AND r.state = 'PUBLISHED' AND r.retired_at IS NULL
        ORDER BY p.published_at DESC, p.post_id ASC LIMIT 100`;
        const related: { card: PublicBlogCard; score: number }[] = [];
        if (categoryIds.length || tagIds.length) {
          for (let i = 0; i < ids.length; i += 25) {
            for (const other of await cards(
              tx,
              locale,
              ids.slice(i, i + 25).map((row) => row.post_id),
            )) {
              const score =
                other.categories.filter((item) => categoryIds.includes(item.id)).length * 2 +
                other.tags.filter((item) => tagIds.includes(item.id)).length;
              if (score > 0) related.push({ card: other, score });
            }
          }
        }
        related.sort(
          (a, b) =>
            b.score - a.score ||
            b.card.publishedAt.localeCompare(a.card.publishedAt) ||
            a.card.id.localeCompare(b.card.id),
        );
        return {
          ...card,
          body: snapshot[locale].body,
          seoTitle: snapshot[locale].seoTitle,
          seoDescription: snapshot[locale].seoDescription,
          alternates: { en: snapshot.en.slug, tr: snapshot.tr.slug },
          related: related.slice(0, 3).map((item) => item.card),
        };
      },
      { isolationLevel: "RepeatableRead", timeout: 15000 },
    );
  }
  async allowsMedia(locale: SiteLocale, slug: string, mediaId: string): Promise<boolean> {
    return this.db.$transaction(
      async (tx) => {
        const selected = await find(tx, locale, slug);
        return (
          !!selected &&
          [selected.card.coverMediaId, selected.card.author.photoMediaId].includes(mediaId)
        );
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
}
