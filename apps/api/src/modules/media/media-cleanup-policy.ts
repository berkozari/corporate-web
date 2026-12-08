import type { MediaStatus } from "../../generated/prisma/enums.js";

export const CLEANUP_GRACE_MS = 10 * 60 * 1000;
export const CLEANUP_BATCH_SIZE = 50;

type Candidate = {
  status: MediaStatus;
  uploadExpiresAt: Date;
  stagingCleanedAt: Date | null;
  mimeType: string | null;
  sizeBytes: bigint | null;
  checksumSha256: string | null;
};

export function cleanupCutoff(now = new Date()): Date {
  return new Date(now.getTime() - CLEANUP_GRACE_MS);
}

export function cleanupAction(asset: Candidate, cutoff: Date): "abandoned" | "staging" | null {
  if (asset.stagingCleanedAt !== null || asset.uploadExpiresAt > cutoff) return null;
  const unverified =
    asset.mimeType === null && asset.sizeBytes === null && asset.checksumSha256 === null;
  const verified =
    asset.mimeType !== null && asset.sizeBytes !== null && asset.checksumSha256 !== null;
  if (unverified && (asset.status === "PENDING_UPLOAD" || asset.status === "DELETING"))
    return "abandoned";
  if (verified && ["UPLOADED", "PROCESSING", "READY", "FAILED"].includes(asset.status))
    return "staging";
  return null;
}
