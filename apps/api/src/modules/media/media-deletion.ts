import { prisma } from "../../lib/prisma.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { assertStorageKey, type ObjectStorage } from "../../lib/storage/s3-storage.js";
import { AppError } from "../../utils/app-error.js";
import { createMediaIdentity } from "./media-domain.js";
import { cleanupCutoff } from "./media-cleanup-policy.js";
import { canRequestDeletion, isVerifiedMedia } from "./media-deletion-policy.js";
import { z } from "zod";

async function lockAsset(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM media_assets WHERE id = ${id}::uuid FOR UPDATE`;
  return tx.mediaAsset.findUnique({ where: { id } });
}
function missing(): AppError {
  return new AppError("Media asset not found", 404, "NOT_FOUND");
}
function conflict(): AppError {
  return new AppError(
    "Media cannot be deleted or referenced in its current state",
    409,
    "MEDIA_STATE_CONFLICT",
  );
}
function referenced(): AppError {
  return new AppError("Media is referenced by content", 409, "MEDIA_IN_USE");
}
function validateId(id: string): void {
  try {
    createMediaIdentity(id);
  } catch {
    throw missing();
  }
}
const ownerKeySchema = z.string().trim().min(1).max(255);
// Future CMS writers must use this helper inside the content transaction.
export async function attachMediaReference(
  tx: Prisma.TransactionClient,
  id: string,
  ownerKey: string,
): Promise<void> {
  validateId(id);
  const key = ownerKeySchema.parse(ownerKey);
  const asset = await lockAsset(tx, id);
  if (!asset) throw missing();
  if (asset.status !== "READY") throw conflict();
  await tx.mediaReference.upsert({
    where: { mediaAssetId_ownerKey: { mediaAssetId: id, ownerKey: key } },
    create: { mediaAssetId: id, ownerKey: key },
    update: {},
  });
}
export async function detachMediaReference(
  tx: Prisma.TransactionClient,
  id: string,
  ownerKey: string,
): Promise<void> {
  validateId(id);
  const key = ownerKeySchema.parse(ownerKey);
  await lockAsset(tx, id);
  await tx.mediaReference.deleteMany({ where: { mediaAssetId: id, ownerKey: key } });
}
type DeletionResult = { id: string; status: "DELETING" | "DELETED" };
export async function requestMediaDeletion(id: string): Promise<DeletionResult> {
  validateId(id);
  return prisma.$transaction(
    async (tx): Promise<DeletionResult> => {
      const asset = await lockAsset(tx, id);
      if (!asset) throw missing();
      if (asset.status === "DELETING" || asset.status === "DELETED")
        return { id, status: asset.status };
      if (!canRequestDeletion(asset)) throw conflict();
      if (await tx.mediaReference.count({ where: { mediaAssetId: id } })) throw referenced();
      await tx.mediaAsset.update({ where: { id }, data: { status: "DELETING" } });
      return { id, status: "DELETING" };
    },
    { isolationLevel: "ReadCommitted" },
  );
}
const deletionWhere = (cutoff: Date): Prisma.MediaAssetWhereInput => ({
  status: "DELETING",
  uploadExpiresAt: { lte: cutoff },
  mimeType: { not: null },
  sizeBytes: { not: null },
  checksumSha256: { not: null },
});
export async function finalizeMediaDeletion(
  id: string,
  storage: Pick<ObjectStorage, "delete">,
  now = new Date(),
): Promise<boolean> {
  const identity = createMediaIdentity(id);
  return prisma.$transaction(
    async (tx) => {
      const asset = await lockAsset(tx, id);
      if (
        !asset ||
        asset.status !== "DELETING" ||
        !isVerifiedMedia(asset) ||
        asset.uploadExpiresAt > cleanupCutoff(now)
      )
        return false;
      if (await tx.mediaReference.count({ where: { mediaAssetId: id } })) throw referenced();
      if (asset.uploadKey !== identity.uploadKey || asset.storageKey !== identity.storageKey)
        throw new Error("Invalid asset identity");
      const variants = await tx.mediaVariant.findMany({
        where: { mediaAssetId: id },
        select: { id: true, storageKey: true },
      });
      for (const variant of variants) {
        assertStorageKey(variant.storageKey);
        if (variant.storageKey !== `media/variants/${id}/${variant.id}.webp`)
          throw new Error("Invalid variant identity");
      }
      // DeleteObject is idempotent. Keep the durable claim and all variant keys on failure.
      await storage.delete(asset.uploadKey);
      for (const variant of variants) await storage.delete(variant.storageKey);
      await storage.delete(asset.storageKey);
      await tx.mediaVariant.deleteMany({ where: { mediaAssetId: id } });
      const deletedAt = new Date();
      await tx.mediaAsset.update({
        where: { id },
        data: { status: "DELETED", deletedAt, stagingCleanedAt: deletedAt },
      });
      return true;
    },
    { isolationLevel: "ReadCommitted", maxWait: 5000, timeout: 120_000 },
  );
}
export async function reconcileMediaDeletions(
  storage: Pick<ObjectStorage, "delete">,
): Promise<void> {
  const now = new Date();
  const rows = await prisma.mediaAsset.findMany({
    where: deletionWhere(cleanupCutoff(now)),
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    take: 5,
    select: { id: true },
  });
  for (const row of rows) {
    try {
      await finalizeMediaDeletion(row.id, storage, now);
    } catch {
      console.error("[MEDIA_DELETE] Cleanup failed; will retry");
      // Move a failing row to the end of the batch, without changing its claim.
      await prisma.mediaAsset.updateMany({
        where: { id: row.id, status: "DELETING" },
        data: { updatedAt: new Date() },
      });
    }
  }
}
