import {
  getBlockMediaIds,
  isPageBlockReady,
  pageBlockContentSchema,
  publicPageSlugSchema,
  publishedPageSchema,
  publicationReadinessSchema,
  summarizeLocaleReadiness,
  type BlockReadiness,
  type PublicationReadinessData,
  type ReadinessState,
  type SiteLocale,
} from "@corporate-web/contracts";
import type { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { MAX_BLOCKS_PER_PAGE } from "./block-domain.js";
import { blockMediaOwnerKey, translatedBlockMediaOwnerKey, lockBlockMedia } from "./block-media.js";

const contentSchema = publishedPageSchema
  .omit({ publishedAt: true })
  .extend({ slug: publicPageSlugSchema });

function pageState(
  source:
    | {
        title: string;
        slug: string;
        body: string;
        seoTitle: string | null;
        seoDescription: string | null;
      }
    | undefined,
): ReadinessState {
  if (!source) return "MISSING";

  if (!source.title.trim()) return "INCOMPLETE";

  const valid = contentSchema.safeParse({
    title: source.title,
    slug: source.slug,
    body: source.body,
    seoTitle: source.seoTitle,
    seoDescription: source.seoDescription,
  });

  return valid.success ? "READY" : "INVALID";
}

type ExpectedMedia = {
  ownerKey: string;
  ids: string[];
  result: BlockReadiness;
};

export async function inspectPublicationReadiness(
  tx: Prisma.TransactionClient,
  pageId: string,
  lockMedia: boolean,
): Promise<PublicationReadinessData> {
  const page = await tx.page.findUnique({
    where: { id: pageId },
    include: {
      translations: {
        where: { locale: "tr" },
      },
      blocks: {
        where: { isEnabled: true },
        orderBy: { position: "asc" },
        take: MAX_BLOCKS_PER_PAGE + 1,
        include: {
          translations: {
            where: { locale: "tr" },
          },
        },
      },
    },
  });

  if (!page) {
    throw new AppError("Page not found", 404, "NOT_FOUND");
  }

  const blockLimitExceeded = page.blocks.length > MAX_BLOCKS_PER_PAGE;

  const checks: Record<SiteLocale, BlockReadiness[]> = {
    en: [],
    tr: [],
  };

  const expected: ExpectedMedia[] = [];

  for (const block of page.blocks) {
    for (const locale of ["en", "tr"] as const) {
      const source =
        locale === "en" ? block : block.translations.find((row) => row.locale === locale);

      const result: BlockReadiness = {
        blockId: block.id,
        type: block.type,
        position: block.position,
        state: "MISSING",
      };

      checks[locale].push(result);

      if (!source) continue;

      if (source.schemaVersion !== block.schemaVersion) {
        result.state = "INVALID";
        continue;
      }

      const parsed = pageBlockContentSchema.safeParse({
        type: block.type,
        schemaVersion: source.schemaVersion,
        data: source.data,
      });

      if (!parsed.success) {
        result.state = "INVALID";
        continue;
      }

      if (!isPageBlockReady(parsed.data)) {
        result.state = "INCOMPLETE";
        continue;
      }

      result.state = "READY";

      expected.push({
        ownerKey:
          locale === "en"
            ? blockMediaOwnerKey(pageId, block.id)
            : translatedBlockMediaOwnerKey(pageId, block.id, "tr"),
        ids: getBlockMediaIds(parsed.data),
        result,
      });
    }
  }

  const ids = [...new Set(expected.flatMap((entry) => entry.ids))];

  // Write callers already hold the parent page lock.
  // Lock the complete EN/TR media set in one stable order.
  if (lockMedia) {
    await lockBlockMedia(tx, ids);
  }

  const references = expected.length
    ? await tx.mediaReference.findMany({
        where: {
          ownerKey: {
            in: expected.map((entry) => entry.ownerKey),
          },
        },
        select: {
          ownerKey: true,
          mediaAssetId: true,
        },
      })
    : [];

  const assets = ids.length
    ? await tx.mediaAsset.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          status: true,
          kind: true,
        },
      })
    : [];

  const readyAssets = new Set(
    assets
      .filter((asset) => asset.status === "READY" && asset.kind === "IMAGE")
      .map((asset) => asset.id),
  );

  const referenceMap = new Map<string, Set<string>>();

  for (const reference of references) {
    const current = referenceMap.get(reference.ownerKey) ?? new Set<string>();

    current.add(reference.mediaAssetId);

    referenceMap.set(reference.ownerKey, current);
  }

  for (const entry of expected) {
    const actual = referenceMap.get(entry.ownerKey) ?? new Set<string>();

    if (
      actual.size !== entry.ids.length ||
      entry.ids.some((id) => !actual.has(id) || !readyAssets.has(id))
    ) {
      entry.result.state = "MEDIA_INVALID";
    }
  }

  const en = summarizeLocaleReadiness(pageState(page), checks.en, blockLimitExceeded);

  const tr = summarizeLocaleReadiness(
    pageState(page.translations.find((row) => row.locale === "tr")),
    checks.tr,
    blockLimitExceeded,
  );

  return publicationReadinessSchema.parse({
    pageId,
    status: page.status,
    blockLimitExceeded,
    canPublish: page.status === "DRAFT" && en.ready && tr.ready,
    locales: { en, tr },
  });
}

// The caller must hold the Page row lock.
export async function assertLocalizedPublicationReady(
  tx: Prisma.TransactionClient,
  pageId: string,
): Promise<void> {
  const report = await inspectPublicationReadiness(tx, pageId, true);

  // Preserve the original default-block error contract.
  if (
    report.blockLimitExceeded ||
    report.locales.en.blocks.some((block) => block.state !== "READY")
  ) {
    throw new AppError(
      "Enabled blocks must be complete and have valid media references before publishing",
      409,
      "PAGE_BLOCK_NOT_READY",
    );
  }

  if (!report.canPublish) {
    throw new AppError(
      "English and Turkish page content and enabled block translations must be ready",
      409,
      "PAGE_TRANSLATION_NOT_READY",
    );
  }
}
