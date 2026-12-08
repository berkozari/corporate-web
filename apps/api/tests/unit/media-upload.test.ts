import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import {
  createUploadSchema,
  detectImageMime,
  MAX_UPLOAD_BYTES,
  verifyUploadBytes,
} from "../../src/modules/media/upload-validation.js";
import { readUploadSnapshot } from "../../src/modules/media/upload.service.js";
import { createS3Client } from "../../src/lib/storage/s3-storage.js";
import { parseStorageConfig } from "../../src/config/storage.schema.js";
import { signStagingUpload } from "../../src/lib/storage/presigned-upload.js";
import { createMediaIdentity } from "../../src/modules/media/media-domain.js";
import type { ObjectStorage } from "../../src/lib/storage/s3-storage.js";
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const fixture = { originalFilename: "sample.png", mimeType: "image/png", sizeBytes: png.length };
describe("Upload input", () => {
  it("accepts valid input", () => expect(createUploadSchema.safeParse(fixture).success).toBe(true));
  it.each([0, -1, 1.5, MAX_UPLOAD_BYTES + 1])("rejects size %s", (sizeBytes) =>
    expect(createUploadSchema.safeParse({ ...fixture, sizeBytes }).success).toBe(false),
  );
  it.each(["../sample.png", "a\\sample.png", "sample.jpg", "a\n.png"])(
    "rejects filename %s",
    (originalFilename) =>
      expect(createUploadSchema.safeParse({ ...fixture, originalFilename }).success).toBe(false),
  );
  it("rejects SVG", () =>
    expect(createUploadSchema.safeParse({ ...fixture, mimeType: "image/svg+xml" }).success).toBe(
      false,
    ));
  it("rejects supplied storage key", () =>
    expect(createUploadSchema.safeParse({ ...fixture, storageKey: "x" }).success).toBe(false));
});
describe("Snapshot validation", () => {
  it("detects PNG", () => expect(detectImageMime(png)).toBe("image/png"));
  it("detects JPEG", () =>
    expect(detectImageMime(Buffer.from([255, 216, 255]))).toBe("image/jpeg"));
  it("detects WebP", () => expect(detectImageMime(Buffer.from("RIFF0000WEBP"))).toBe("image/webp"));
  it("rejects spoofed MIME", () =>
    expect(() => verifyUploadBytes(Buffer.from("12345678"), 8, "image/png")).toThrow());
  it("rejects truncated bytes", () =>
    expect(() => verifyUploadBytes(png, 9, "image/png")).toThrow());
  function source(
    bytes: Buffer,
    sizeBytes = png.length,
    mimeType = "image/png",
  ): Pick<ObjectStorage, "get"> {
    return {
      get: async () => ({
        body: Readable.from([bytes]) as unknown as Awaited<
          ReturnType<ObjectStorage["get"]>
        >["body"],
        sizeBytes,
        mimeType,
      }),
    };
  }
  it("returns the verified snapshot", async () =>
    expect(await readUploadSnapshot(source(png), "key", 8, "image/png")).toEqual(png));
  it("rejects an oversized stream despite declared metadata", async () =>
    expect(
      readUploadSnapshot(source(Buffer.concat([png, png])), "key", 8, "image/png"),
    ).rejects.toMatchObject({ code: "INVALID_UPLOAD" }));
  it("rejects object MIME mismatch", async () =>
    expect(
      readUploadSnapshot(source(png, 8, "image/jpeg"), "key", 8, "image/png"),
    ).rejects.toMatchObject({ code: "INVALID_UPLOAD" }));
});
describe("Presigned URL", () => {
  const config = parseStorageConfig({
    S3_ENDPOINT: "http://127.0.0.1:9004",
    S3_ACCESS_KEY: "fixture",
    S3_SECRET_KEY: "fixture-secret",
  });
  it("signs only staging and includes size, MIME and expiry", async () => {
    const client = createS3Client(config);
    try {
      const identity = createMediaIdentity();
      const url = new URL(
        await signStagingUpload(config, client, identity.uploadKey, "image/png", 8),
      );
      expect(url.pathname).toBe(`/${config.S3_BUCKET}/${identity.uploadKey}`);
      expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
      expect(url.searchParams.get("X-Amz-SignedHeaders")?.split(";")).toEqual(
        expect.arrayContaining(["content-type", "content-length"]),
      );
      await expect(
        signStagingUpload(config, client, identity.storageKey, "image/png", 8),
      ).rejects.toMatchObject({ code: "STORAGE_INVALID_INPUT" });
    } finally {
      client.destroy();
    }
  });
});
