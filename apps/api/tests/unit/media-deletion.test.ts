import { describe, expect, it } from "vitest";
import {
  canRequestDeletion,
  isVerifiedMedia,
} from "../../src/modules/media/media-deletion-policy.js";
import type { MediaStatus } from "../../src/generated/prisma/enums.js";
const verified = { mimeType: "image/png", sizeBytes: 10n, checksumSha256: "a".repeat(64) };
describe("media deletion policy", () => {
  it.each(["READY", "FAILED"] as const)("allows verified %s", (status) =>
    expect(canRequestDeletion({ ...verified, status })).toBe(true),
  );
  it.each(["PENDING_UPLOAD", "UPLOADED", "PROCESSING", "DELETING", "DELETED"] as MediaStatus[])(
    "rejects %s",
    (status) => expect(canRequestDeletion({ ...verified, status })).toBe(false),
  );
  it("rejects unverified failures", () =>
    expect(
      canRequestDeletion({
        status: "FAILED",
        mimeType: null,
        sizeBytes: null,
        checksumSha256: null,
      }),
    ).toBe(false));
  it("rejects incomplete metadata", () =>
    expect(isVerifiedMedia({ ...verified, status: "READY", checksumSha256: null })).toBe(false));
});
