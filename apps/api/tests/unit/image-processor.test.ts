import { createHash } from "node:crypto";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  optimizeImage,
  ImageProcessingError,
  MAX_IMAGE_BYTES,
} from "../../src/modules/media/image-processor.js";
import { createVariantIdentity } from "../../src/modules/media/image-variants.js";
import { assertStorageKey } from "../../src/lib/storage/s3-storage.js";

const assetId = "550e8400-e29b-41d4-a716-446655440000";
const variantId = "550e8400-e29b-41d4-a716-446655440001";
function fixture(width = 40, height = 20) {
  return sharp({
    create: { width, height, channels: 4, background: { r: 30, g: 120, b: 220, alpha: 0.5 } },
  });
}

describe("Image optimization", () => {
  it.each(["jpeg", "png", "webp"] as const)(
    "decodes %s and produces three WebP variants",
    async (format) => {
      const bytes = await fixture().toFormat(format).toBuffer();
      const result = await optimizeImage(bytes, `image/${format}`);
      expect(result.variants.map((v) => v.kind)).toEqual(["THUMBNAIL", "MEDIUM", "LARGE"]);
      for (const variant of result.variants) {
        const meta = await sharp(variant.bytes).metadata();
        expect(meta.format).toBe("webp");
        expect(variant.sizeBytes).toBe(variant.bytes.length);
        expect(variant.checksumSha256).toBe(
          createHash("sha256").update(variant.bytes).digest("hex"),
        );
        expect([meta.width, meta.height]).toEqual([40, 20]);
      }
    },
  );
  it("resizes inside the target edges with no distortion", async () => {
    const result = await optimizeImage(await fixture(2400, 1600).png().toBuffer(), "image/png");
    expect(result.variants.map((v) => [v.width, v.height])).toEqual([
      [320, 213],
      [960, 640],
      [1920, 1280],
    ]);
  }, 20_000);
  it("applies EXIF orientation and strips metadata", async () => {
    const bytes = await fixture().jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const result = await optimizeImage(bytes, "image/jpeg");
    expect([result.width, result.height]).toEqual([20, 40]);
    for (const variant of result.variants) {
      const meta = await sharp(variant.bytes).metadata();
      expect([meta.width, meta.height]).toEqual([20, 40]);
      expect(meta.exif).toBeUndefined();
      expect(meta.orientation).toBeUndefined();
    }
  });
  it("preserves transparency", async () => {
    const result = await optimizeImage(await fixture().png().toBuffer(), "image/png");
    expect((await sharp(result.variants[0]!.bytes).metadata()).hasAlpha).toBe(true);
  });
  it("rejects a mismatched decoded format", async () => {
    await expect(
      optimizeImage(await fixture().png().toBuffer(), "image/jpeg"),
    ).rejects.toBeInstanceOf(ImageProcessingError);
  });
  it("rejects a magic-byte-only image", async () => {
    await expect(
      optimizeImage(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), "image/png"),
    ).rejects.toBeInstanceOf(ImageProcessingError);
  });
  it("rejects a truncated PNG", async () => {
    const bytes = await fixture().png().toBuffer();
    await expect(
      optimizeImage(bytes.subarray(0, bytes.length - 12), "image/png"),
    ).rejects.toBeInstanceOf(ImageProcessingError);
  });
  it("rejects over-limit dimensions before decoding pixels", async () => {
    const bytes = await fixture(4500, 4500).png().toBuffer();
    await expect(optimizeImage(bytes, "image/png")).rejects.toBeInstanceOf(ImageProcessingError);
  }, 20_000);
  it("rejects oversized encoded input", async () => {
    await expect(
      optimizeImage(Buffer.alloc(MAX_IMAGE_BYTES + 1), "image/png"),
    ).rejects.toBeInstanceOf(ImageProcessingError);
  });
  it.each([
    [
      "image/png",
      "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAACGFjVEwAAAACAAAAAPONk3AAAAAaZmNUTAAAAAAAAAAEAAAABAAAAAAAAAAAAAEACgAAV3ID4QAAABVJREFUeJxj/M/A8J8BCTAxoAHCAgCD0QIGApDvWAAAABpmY1RMAAAAAQAAAAQAAAAEAAAAAAAAAAAAAQAKAADMAek1AAAAGWZkQVQAAAACeJxjZGD4/58BCTAxoAHCAgCB0wIGTKM7fwAAAABJRU5ErkJggg==",
    ],
    [
      "image/webp",
      "UklGRsQAAABXRUJQVlA4WAoAAAACAAAAAwAAAwAAQU5JTQYAAAAAAAAAAABBTk1GSgAAAAAAAAAAAAMAAAMAAGQAAAJWUDggMgAAADABAJ0BKgQABAABQCYloAADcAD+8ut///mwP/bz/wR6Af//0uD//pcH//S4P/SkAAAAQU5NRkYAAAAAAAAAAAADAAADAABkAAAAVlA4IC4AAAA0AQCdASoEAAQAAAAmJaAAA3AA/vtV4///S4P/+lwf/9Lg/9Lg//rV5Vesq6AA",
    ],
  ])("rejects animated %s", async (mime, encoded) => {
    await expect(optimizeImage(Buffer.from(encoded, "base64"), mime)).rejects.toBeInstanceOf(
      ImageProcessingError,
    );
  });
  it("rejects SVG input", async () => {
    await expect(
      optimizeImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), "image/svg+xml"),
    ).rejects.toBeInstanceOf(ImageProcessingError);
  });
});

describe("Variant identity", () => {
  it("generates a canonical private key accepted by the adapter", () => {
    const variant = createVariantIdentity(assetId, variantId);
    expect(variant.storageKey).toBe(`media/variants/${assetId}/${variantId}.webp`);
    expect(() => assertStorageKey(variant.storageKey)).not.toThrow();
  });
  it("rejects traversal and noncanonical variant keys", () => {
    expect(() => createVariantIdentity("../bad")).toThrow();
    expect(() => assertStorageKey(`media/variants/${assetId}/../bad.webp`)).toThrow();
    expect(() => assertStorageKey(`media/variants/${assetId}/${variantId}.png`)).toThrow();
    expect(() => assertStorageKey(`media/variants/${assetId}/${variantId}.webp\n`)).toThrow();
  });
  it("uses different object keys for separate attempts", () => {
    expect(createVariantIdentity(assetId).storageKey).not.toBe(
      createVariantIdentity(assetId).storageKey,
    );
  });
});
