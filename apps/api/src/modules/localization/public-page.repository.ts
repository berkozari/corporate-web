import {
  publicPageVariantSchema,
  publicPageSchema,
  publicPageSlugSchema,
  pageBlockContentSchema,
  isPageBlockReady,
  type SiteLocale,
  type PublicPageVariant,
  type PublicPageData,
  type PageBlockContent,
} from "@corporate-web/contracts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";

export const publicPageInclude = {
  translations: {
    where: { locale: "tr" },
  },
  blocks: {
    where: { isEnabled: true },
    orderBy: { position: "asc" },
    take: 101,
    include: {
      translations: {
        where: { locale: "tr" },
      },
    },
  },
} satisfies Prisma.PageInclude;

type Snapshot = Prisma.PageGetPayload<{
  include: typeof publicPageInclude;
}>;

export function resolvePublicVariant(page: Snapshot, locale: SiteLocale): PublicPageVariant | null {
  if (page.status !== "PUBLISHED" || !page.publishedAt || page.blocks.length > 100) return null;

  const source = locale === "en" ? page : page.translations.find((row) => row.locale === locale);

  if (!source || !source.title.trim() || !publicPageSlugSchema.safeParse(source.slug).success)
    return null;

  const blocks: PageBlockContent[] = [];

  for (const block of page.blocks) {
    const localized =
      locale === "en" ? block : block.translations.find((row) => row.locale === locale);

    if (!localized || localized.schemaVersion !== block.schemaVersion) return null;

    const parsed = pageBlockContentSchema.safeParse({
      type: block.type,
      schemaVersion: localized.schemaVersion,
      data: localized.data,
    });

    if (!parsed.success || !isPageBlockReady(parsed.data)) {
      return null;
    }

    blocks.push(parsed.data);
  }

  const variant = publicPageVariantSchema.safeParse({
    locale,
    title: source.title,
    slug: source.slug,
    body: source.body,
    seoTitle: source.seoTitle,
    seoDescription: source.seoDescription,
    publishedAt: page.publishedAt.toISOString(),
    blocks,
  });

  return variant.success ? variant.data : null;
}

export class PublicPageRepository {
  constructor(private readonly db: PrismaClient) {}

  async resolve(locale: SiteLocale, slug: string): Promise<PublicPageData | null> {
    return this.db.$transaction(
      async (tx) => {
        const page = await tx.page.findFirst({
          where: {
            status: "PUBLISHED",
            publishedAt: { not: null },
            ...(locale === "en"
              ? { slug }
              : {
                  translations: {
                    some: { locale, slug },
                  },
                }),
          },
          include: publicPageInclude,
        });

        if (!page) return null;

        const en = resolvePublicVariant(page, "en");
        const tr = resolvePublicVariant(page, "tr");

        const selected = locale === "en" ? en : tr;

        if (!selected || selected.slug !== slug) {
          return null;
        }

        return publicPageSchema.parse({
          ...selected,
          alternates: {
            en: en?.slug ?? null,
            tr: tr?.slug ?? null,
          },
        });
      },
      {
        isolationLevel: "RepeatableRead",
      },
    );
  }
}
