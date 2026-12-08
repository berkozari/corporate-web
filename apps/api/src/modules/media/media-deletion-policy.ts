import type { MediaStatus } from "../../generated/prisma/enums.js";
export type DeletionCandidate = {
  status: MediaStatus;
  mimeType: string | null;
  sizeBytes: bigint | null;
  checksumSha256: string | null;
};
export function isVerifiedMedia(asset: DeletionCandidate): boolean {
  return asset.mimeType !== null && asset.sizeBytes !== null && asset.checksumSha256 !== null;
}
export function canRequestDeletion(asset: DeletionCandidate): boolean {
  return (asset.status === "READY" || asset.status === "FAILED") && isVerifiedMedia(asset);
}
