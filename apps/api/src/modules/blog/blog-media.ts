import type { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { attachMediaReference, detachMediaReference } from "../media/media-deletion.js";
export const blogPostMediaKey = (id: string) => `blog:post:${id.toLowerCase()}:cover`;
export const blogAuthorMediaKey = (id: string) => `blog:author:${id.toLowerCase()}:photo`;
export async function currentBlogMedia(tx: Prisma.TransactionClient, ownerKey: string) {
  const rows = await tx.mediaReference.findMany({
    where: { ownerKey },
    select: { mediaAssetId: true },
    take: 2,
  });
  if (rows.length > 1) throw new Error("Duplicate blog media references");
  return rows[0]?.mediaAssetId ?? null;
}
export async function replaceBlogMedia(
  tx: Prisma.TransactionClient,
  ownerKey: string,
  next: string | null,
) {
  const before = await currentBlogMedia(tx, ownerKey);
  for (const mediaId of [
    ...new Set([before, next].filter((value): value is string => value !== null)),
  ].sort()) {
    await tx.$queryRaw`SELECT id FROM media_assets WHERE id = ${mediaId}::uuid FOR UPDATE`;
  }
  if (next !== null) {
    const asset = await tx.mediaAsset.findUnique({
      where: { id: next },
      select: { status: true, kind: true },
    });
    if (!asset) throw new AppError("Media asset not found", 404, "NOT_FOUND");
    if (asset.status !== "READY" || asset.kind !== "IMAGE")
      throw new AppError("Only ready images can be selected", 409, "MEDIA_STATE_CONFLICT");
  }
  if (before !== next) {
    if (before !== null) await detachMediaReference(tx, before, ownerKey);
    if (next !== null) await attachMediaReference(tx, next, ownerKey);
  }
  return next;
}
