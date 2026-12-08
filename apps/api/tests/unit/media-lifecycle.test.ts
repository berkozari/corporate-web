import { describe, expect, it } from "vitest";
import type { MediaStatus } from "../../src/generated/prisma/enums.js";
import {
  mediaMetadataSchema,
  imageDimensionsSchema,
} from "../../src/modules/media/media-metadata.js";
import { cleanupAction, cleanupCutoff } from "../../src/modules/media/media-cleanup-policy.js";

const cutoff = new Date("2026-12-01T00:00:00Z");
const pending = {
  status: "PENDING_UPLOAD" as MediaStatus,
  uploadExpiresAt: cutoff,
  stagingCleanedAt: null,
  mimeType: null,
  sizeBytes: null,
  checksumSha256: null,
};
const verified = {
  ...pending,
  mimeType: "image/png",
  sizeBytes: 8n,
  checksumSha256: "a".repeat(64),
};

describe("Media metadata", () => {
  it("trims metadata and clears blank values", () => {
    expect(mediaMetadataSchema.parse({ title: " Example ", altText: " " })).toEqual({
      title: "Example",
      altText: null,
    });
  });
  it("allows explicit null and preserves omission", () => {
    expect(mediaMetadataSchema.parse({ title: null })).toEqual({ title: null });
  });
  it.each([
    {},
    { title: "x".repeat(256) },
    { altText: "x".repeat(501) },
    { title: "x", status: "READY" },
  ])("rejects invalid metadata %#", (input) => {
    expect(mediaMetadataSchema.safeParse(input).success).toBe(false);
  });
  it("validates positive integer dimensions", () => {
    expect(imageDimensionsSchema.safeParse({ width: 1, height: 2 }).success).toBe(true);
    expect(imageDimensionsSchema.safeParse({ width: 0, height: 2 }).success).toBe(false);
    expect(imageDimensionsSchema.safeParse({ width: 1.5, height: 2 }).success).toBe(false);
  });
});

describe("Media cleanup eligibility", () => {
  it("uses a ten minute grace period", () => {
    expect(cleanupCutoff(new Date(cutoff.getTime() + 600000))).toEqual(cutoff);
  });
  it("selects expired pending uploads", () => {
    expect(cleanupAction(pending, cutoff)).toBe("abandoned");
  });
  it("retries an abandoned deleting record", () => {
    expect(cleanupAction({ ...pending, status: "DELETING" }, cutoff)).toBe("abandoned");
  });
  it("preserves live uploads", () => {
    expect(
      cleanupAction({ ...pending, uploadExpiresAt: new Date(cutoff.getTime() + 1) }, cutoff),
    ).toBeNull();
  });
  it.each(["UPLOADED", "PROCESSING", "READY", "FAILED"] as const)(
    "only removes staging for %s",
    (status) => {
      expect(cleanupAction({ ...verified, status }, cutoff)).toBe("staging");
    },
  );
  it("skips verified deleting assets and terminal records", () => {
    expect(cleanupAction({ ...verified, status: "DELETING" }, cutoff)).toBeNull();
    expect(cleanupAction({ ...pending, status: "DELETED" }, cutoff)).toBeNull();
  });
  it("skips cleaned or inconsistent records", () => {
    expect(
      cleanupAction({ ...verified, status: "READY", stagingCleanedAt: cutoff }, cutoff),
    ).toBeNull();
    expect(
      cleanupAction({ ...pending, status: "PENDING_UPLOAD", mimeType: "image/png" }, cutoff),
    ).toBeNull();
  });
});
