import { describe, expect, it } from "vitest";
import type { MediaStatus } from "../../src/generated/prisma/enums.js";
import { canTransitionMedia, createMediaIdentity } from "../../src/modules/media/media-domain.js";

const statuses: MediaStatus[] = [
  "PENDING_UPLOAD",
  "UPLOADED",
  "PROCESSING",
  "READY",
  "FAILED",
  "DELETING",
  "DELETED",
];
const allowed: Record<MediaStatus, MediaStatus[]> = {
  PENDING_UPLOAD: ["UPLOADED", "FAILED", "DELETING"],
  UPLOADED: ["PROCESSING", "FAILED", "DELETING"],
  PROCESSING: ["READY", "FAILED", "DELETING"],
  READY: ["DELETING"],
  FAILED: ["DELETING"],
  DELETING: ["DELETED"],
  DELETED: [],
};

describe("Media lifecycle", () => {
  it.each(statuses)("enforces transitions from %s", (from) => {
    for (const to of statuses) {
      expect(canTransitionMedia(from, to)).toBe(allowed[from].includes(to));
    }
  });
});

describe("Media storage identity", () => {
  it("uses distinct staging and original prefixes", () => {
    const id = "550e8400-e29b-41d4-a716-446655440000";
    expect(createMediaIdentity(id)).toEqual({
      id,
      uploadKey: `media/staging/${id}`,
      storageKey: `media/originals/${id}`,
    });
  });
  it("generates unique identities", () => {
    const first = createMediaIdentity();
    const second = createMediaIdentity();
    expect(first.id).not.toBe(second.id);
    expect(first.storageKey).not.toBe(second.storageKey);
  });
  it.each([
    "../photo.png",
    "https://example.com/file",
    "550E8400-E29B-41D4-A716-446655440000",
    "550e8400-e29b-11d4-a716-446655440000",
  ])("rejects invalid identity %s", (value) => {
    expect(() => createMediaIdentity(value)).toThrow();
  });
});
