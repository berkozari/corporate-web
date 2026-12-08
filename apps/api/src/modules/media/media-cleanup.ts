import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import type { ObjectStorage } from "../../lib/storage/s3-storage.js";
import { createMediaIdentity } from "./media-domain.js";

import { CLEANUP_BATCH_SIZE, cleanupAction, cleanupCutoff } from "./media-cleanup-policy.js";

export function cleanupWhere(cutoff: Date): Prisma.MediaAssetWhereInput {
  return {
    stagingCleanedAt: null,
    uploadExpiresAt: { lte: cutoff },
    OR: [
      {
        status: { in: ["PENDING_UPLOAD", "DELETING"] },
        mimeType: null,
        sizeBytes: null,
        checksumSha256: null,
      },
      {
        status: { in: ["UPLOADED", "PROCESSING", "READY", "FAILED"] },
        mimeType: { not: null },
        sizeBytes: { not: null },
        checksumSha256: { not: null },
      },
    ],
  };
}

export async function findCleanupCandidates(cutoff: Date) {
  return prisma.mediaAsset.findMany({
    where: cleanupWhere(cutoff),
    orderBy: [{ uploadExpiresAt: "asc" }, { id: "asc" }],
    take: CLEANUP_BATCH_SIZE,
    select: {
      id: true,
      status: true,
      uploadExpiresAt: true,
      stagingCleanedAt: true,
      mimeType: true,
      sizeBytes: true,
      checksumSha256: true,
    },
  });
}

export async function cleanMediaAsset(
  id: string,
  storage: Pick<ObjectStorage, "delete">,
  now = new Date(),
): Promise<"abandoned" | "staging" | "skipped"> {
  const identity = createMediaIdentity(id);
  const cutoff = cleanupCutoff(now);
  // Persist the claim first. On storage failure or process exit, DELETING is retryable.
  await prisma.mediaAsset.updateMany({
    where: {
      id,
      status: "PENDING_UPLOAD",
      stagingCleanedAt: null,
      uploadExpiresAt: { lte: cutoff },
      mimeType: null,
      sizeBytes: null,
      checksumSha256: null,
    },
    data: { status: "DELETING" },
  });
  return prisma.$transaction(
    async (tx) => {
      // The upload completion service uses the same row lock.
      await tx.$queryRaw`SELECT id FROM media_assets WHERE id = ${id}::uuid FOR UPDATE`;
      const asset = await tx.mediaAsset.findUnique({ where: { id } });
      if (!asset) return "skipped";
      const action = cleanupAction(asset, cutoff);
      if (!action || asset.status === "PENDING_UPLOAD") return "skipped";
      if (asset.uploadKey !== identity.uploadKey || asset.storageKey !== identity.storageKey)
        throw new Error("Media storage identity mismatch");
      await storage.delete(asset.uploadKey);
      if (action === "abandoned") {
        await storage.delete(asset.storageKey);
        const deletedAt = new Date();
        await tx.mediaAsset.update({
          where: { id },
          data: { status: "DELETED", deletedAt, stagingCleanedAt: deletedAt },
        });
      } else {
        await tx.mediaAsset.update({ where: { id }, data: { stagingCleanedAt: new Date() } });
      }
      return action;
    },
    { maxWait: 5000, timeout: 60_000 },
  );
}
