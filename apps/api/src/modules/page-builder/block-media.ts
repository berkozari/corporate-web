import { getBlockMediaIds, type PageBlockContent } from "@corporate-web/contracts";
import { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";

export function blockMediaOwnerKey(pageId: string, blockId: string): string {
  return `page:${pageId.toLowerCase()}:block:${blockId.toLowerCase()}`;
}

export async function lockBlockMedia(tx: Prisma.TransactionClient, ids: string[]): Promise<void> {
  const sorted = [...new Set(ids)].sort();
  if (sorted.length === 0) return;
  // The existing media deletion path locks these same rows before checking references.
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM media_assets WHERE id IN (${Prisma.join(sorted.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`,
  );
}

export async function assertReadyBlockMedia(
  tx: Prisma.TransactionClient,
  ids: string[],
): Promise<void> {
  const unique = [...new Set(ids)];
  if (!unique.length) return;
  const assets = await tx.mediaAsset.findMany({
    where: { id: { in: unique } },
    select: { id: true, status: true, kind: true },
  });
  if (assets.length !== unique.length)
    throw new AppError("Media asset not found", 404, "NOT_FOUND");
  if (assets.some((asset) => asset.status !== "READY" || asset.kind !== "IMAGE"))
    throw new AppError("Only ready images can be selected", 409, "MEDIA_STATE_CONFLICT");
}

// Caller holds the parent Page row lock. References and JSON data commit together.
export async function replaceBlockMedia(
  tx: Prisma.TransactionClient,
  pageId: string,
  blockId: string,
  content: PageBlockContent | null,
  locale?: "tr",
): Promise<void> {
  const ownerKey = locale
    ? translatedBlockMediaOwnerKey(pageId, blockId, locale)
    : blockMediaOwnerKey(pageId, blockId);
  const current = await tx.mediaReference.findMany({
    where: { ownerKey },
    select: { mediaAssetId: true },
  });
  const before = current.map((row) => row.mediaAssetId);
  const next = content === null ? [] : getBlockMediaIds(content);
  await lockBlockMedia(tx, [...before, ...next]);
  await assertReadyBlockMedia(tx, next);
  const removed = before.filter((id) => !next.includes(id));
  const added = next.filter((id) => !before.includes(id));
  if (removed.length)
    await tx.mediaReference.deleteMany({ where: { ownerKey, mediaAssetId: { in: removed } } });
  if (added.length)
    await tx.mediaReference.createMany({
      data: added.map((mediaAssetId) => ({ mediaAssetId, ownerKey })),
    });
}

export function translatedBlockMediaOwnerKey(
  pageId: string,
  blockId: string,
  locale: "tr",
): string {
  return `${blockMediaOwnerKey(pageId, blockId)}:locale:${locale}`;
}

// Caller holds the parent page lock.
export async function detachAllBlockMedia(
  tx: Prisma.TransactionClient,
  pageId: string,
  blockId: string,
): Promise<void> {
  const key = blockMediaOwnerKey(pageId, blockId);

  const where = {
    OR: [{ ownerKey: key }, { ownerKey: { startsWith: `${key}:locale:` } }],
  };

  const references = await tx.mediaReference.findMany({
    where,
    select: { mediaAssetId: true },
  });

  await lockBlockMedia(
    tx,
    references.map((row) => row.mediaAssetId),
  );

  await tx.mediaReference.deleteMany({ where });
}
