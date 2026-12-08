import { createHash } from "node:crypto";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import type { ObjectStorage } from "../../lib/storage/s3-storage.js";
import { AppError } from "../../utils/app-error.js";
import { createMediaIdentity } from "./media-domain.js";
import { readUploadSnapshot } from "./upload.service.js";
import { optimizeImage, ImageProcessingError } from "./image-processor.js";
import { createVariantIdentity } from "./image-variants.js";
import { claimProcessing, releaseProcessing } from "./media-processing-lease.js";

type Storage = Pick<ObjectStorage, "get" | "put" | "delete">;
type Outcome = "ready" | "skipped" | "retry-scheduled" | "failed";
let active = false;

// Standalone verification keeps the previous terminal-failure behavior.
export function processImageAsset(id: string, storage: Storage): Promise<Outcome> {
  return process(id, storage);
}
export function processQueuedImage(
  id: string,
  generation: number,
  storage: Storage,
): Promise<Outcome> {
  return process(id, storage, generation);
}
async function process(id: string, storage: Storage, generation?: number): Promise<Outcome> {
  const identity = createMediaIdentity(id);
  if (active) return "skipped";
  active = true;
  const attempted: string[] = [];
  let claim: Awaited<ReturnType<typeof claimProcessing>> = null;
  let publishing = false;
  try {
    const selected =
      generation ??
      (await prisma.mediaAsset.findUnique({ where: { id }, select: { processingAttempts: true } }))
        ?.processingAttempts;
    if (selected === undefined) return "skipped";
    claim = await claimProcessing(id, selected);
    if (!claim) return "skipped";
    const token = claim.token;
    const asset = await prisma.mediaAsset.findUniqueOrThrow({ where: { id } });
    if (
      asset.status !== "PROCESSING" ||
      asset.processingToken !== token ||
      asset.storageKey !== identity.storageKey ||
      !asset.mimeType ||
      asset.sizeBytes === null ||
      !asset.checksumSha256
    )
      throw new ImageProcessingError();
    const bytes = await readUploadSnapshot(
      storage,
      asset.storageKey,
      Number(asset.sizeBytes),
      asset.mimeType,
    );
    if (createHash("sha256").update(bytes).digest("hex") !== asset.checksumSha256)
      throw new ImageProcessingError();
    const image = await optimizeImage(bytes, asset.mimeType);
    const rows: Prisma.MediaVariantCreateManyInput[] = [];
    for (const variant of image.variants) {
      const variantIdentity = createVariantIdentity(id);
      attempted.push(variantIdentity.storageKey);
      await storage.put(variantIdentity.storageKey, variant.bytes, variant.mimeType);
      rows.push({
        ...variantIdentity,
        kind: variant.kind,
        mimeType: variant.mimeType,
        width: variant.width,
        height: variant.height,
        sizeBytes: BigInt(variant.sizeBytes),
        checksumSha256: variant.checksumSha256,
      });
    }
    // Never remove possibly committed objects after an ambiguous database outcome.
    publishing = true;
    await prisma.$transaction(async (tx) => {
      const updated = await tx.mediaAsset.updateMany({
        where: {
          id,
          status: "PROCESSING",
          processingToken: token,
          processingLeaseUntil: { gt: new Date() },
          checksumSha256: asset.checksumSha256,
        },
        data: {
          status: "READY",
          width: image.width,
          height: image.height,
          processingToken: null,
          processingLeaseUntil: null,
        },
      });
      if (updated.count !== 1) throw new Error("Processing lease lost");
      await tx.mediaVariant.createMany({ data: rows });
    });
    return "ready";
  } catch (error) {
    if (!claim) throw error;
    if (!publishing) await Promise.allSettled(attempted.map((key) => storage.delete(key)));
    const permanent =
      error instanceof ImageProcessingError ||
      (error instanceof AppError && error.statusCode === 422);
    const result = await releaseProcessing(
      id,
      claim.token,
      claim.attempt,
      generation !== undefined && !permanent,
    );
    if (generation === undefined) throw error;
    return result;
  } finally {
    active = false;
  }
}
