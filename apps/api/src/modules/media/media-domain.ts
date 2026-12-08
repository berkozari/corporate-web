import { randomUUID } from "node:crypto";
import type { MediaStatus } from "../../generated/prisma/enums.js";

const transitions: Record<MediaStatus, readonly MediaStatus[]> = {
  PENDING_UPLOAD: ["UPLOADED", "FAILED", "DELETING"],
  UPLOADED: ["PROCESSING", "FAILED", "DELETING"],
  PROCESSING: ["READY", "FAILED", "DELETING"],
  READY: ["DELETING"],
  FAILED: ["DELETING"],
  DELETING: ["DELETED"],
  DELETED: [],
};

export function canTransitionMedia(from: MediaStatus, to: MediaStatus): boolean {
  return transitions[from]?.includes(to) ?? false;
}

export function createMediaIdentity(id: string = randomUUID()) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) {
    throw new Error("Expected a canonical UUID v4");
  }
  return {
    id,
    uploadKey: `media/staging/${id}`,
    storageKey: `media/originals/${id}`,
  };
}
