import type { RevisionSnapshot } from "@corporate-web/contracts";
import type { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { inspectPublicationReadiness } from "../page-builder/block-publication.js";
import { pageMediaKeys } from "../pages/page-media.policy.js";

// The caller must hold the Page lock and all old/new media locks and verify the approved snapshot.
// The legacy tables are the live read projection, not editable revision history.
export async function projectPublishedSnapshot(
  tx: Prisma.TransactionClient,
  pageId: string,
  snapshot: RevisionSnapshot,
  actorId: string,
  publishedAt: Date,
): Promise<void> {
  const ids = snapshot.blocks.map((block) => block.sourceBlockId);
  if (
    ids.length &&
    (await tx.pageBlock.count({ where: { id: { in: ids }, pageId: { not: pageId } } }))
  ) {
    throw new AppError(
      "Block identity belongs to another page",
      409,
      "REVISION_PROJECTION_CONFLICT",
    );
  }
  const mediaWhere = {
    OR: [
      { ownerKey: { in: Object.values(pageMediaKeys(pageId)) } },
      { ownerKey: { startsWith: `page:${pageId}:block:` } },
    ],
  };
  // Revision pins are deliberately excluded; old published snapshots retain their assets.
  await tx.mediaReference.deleteMany({ where: mediaWhere });
  await tx.pageBlock.deleteMany({ where: { pageId } });
  await tx.pageTranslation.deleteMany({ where: { pageId } });
  await tx.page.update({
    where: { id: pageId },
    data: {
      ...snapshot.page,
      status: "PUBLISHED",
      publishedAt,
      updatedById: actorId,
    },
  });
  if (snapshot.translations.length)
    await tx.pageTranslation.createMany({
      data: snapshot.translations.map((row) => ({ ...row, pageId })),
    });
  if (snapshot.blocks.length)
    await tx.pageBlock.createMany({
      data: snapshot.blocks.map((block) => ({
        id: block.sourceBlockId,
        pageId,
        type: block.type,
        position: block.position,
        schemaVersion: block.schemaVersion,
        isEnabled: block.isEnabled,
        data: block.data as Prisma.InputJsonValue,
      })),
    });
  const translations = snapshot.blocks.flatMap((block) =>
    block.translations.map((row) => ({
      blockId: block.sourceBlockId,
      locale: row.locale,
      schemaVersion: row.schemaVersion,
      data: row.data as Prisma.InputJsonValue,
    })),
  );
  if (translations.length) await tx.pageBlockTranslation.createMany({ data: translations });
  if (snapshot.mediaReferences.length)
    await tx.mediaReference.createMany({ data: snapshot.mediaReferences });
  // Verify the actual materialized content using the existing localized public readiness rules.
  const report = await inspectPublicationReadiness(tx, pageId, false);
  if (report.blockLimitExceeded || !report.locales.en.ready || !report.locales.tr.ready) {
    throw new AppError(
      "Materialized revision is not publication ready",
      409,
      "PAGE_TRANSLATION_NOT_READY",
    );
  }
}
