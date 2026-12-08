import { randomUUID } from "node:crypto";

export const IMAGE_VARIANTS = [
  { kind: "THUMBNAIL", maxEdge: 320, quality: 75 },
  { kind: "MEDIUM", maxEdge: 960, quality: 80 },
  { kind: "LARGE", maxEdge: 1920, quality: 85 },
] as const;
export type ImageVariantKind = (typeof IMAGE_VARIANTS)[number]["kind"];

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function createVariantIdentity(mediaAssetId: string, id: string = randomUUID()) {
  if (!uuid.test(mediaAssetId) || !uuid.test(id) || /[\r\n]/.test(mediaAssetId + id)) {
    throw new Error("Invalid variant identity");
  }
  return { id, mediaAssetId, storageKey: `media/variants/${mediaAssetId}/${id}.webp` };
}
