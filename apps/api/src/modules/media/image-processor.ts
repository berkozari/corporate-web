import { createHash } from "node:crypto";
import sharp from "sharp";
import { IMAGE_VARIANTS, type ImageVariantKind } from "./image-variants.js";

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_IMAGE_PIXELS = 20_000_000;
const MAX_IMAGE_EDGE = 12_000;
const mimeByFormat: Readonly<Record<string, string>> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export class ImageProcessingError extends Error {
  constructor() {
    super("Image could not be safely decoded or optimized");
    this.name = "ImageProcessingError";
  }
}

function rejectAnimatedPng(bytes: Buffer): void {
  // Inspect chunk headers without allocating or trusting chunk lengths.
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString("ascii", offset + 4, offset + 8);
    if (
      length > bytes.length - offset - 12 ||
      type === "acTL" ||
      type === "fcTL" ||
      type === "fdAT"
    )
      throw new ImageProcessingError();
    offset += length + 12;
    if (type === "IEND") return;
  }
  throw new ImageProcessingError();
}

function matchesSignature(bytes: Buffer, mime: string): boolean {
  if (mime === "image/png")
    return (
      bytes.length >= 8 &&
      bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    );
  if (mime === "image/jpeg")
    return bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  return (
    mime === "image/webp" &&
    bytes.length >= 12 &&
    bytes.subarray(0, 4).equals(Buffer.from("RIFF")) &&
    bytes.subarray(8, 12).equals(Buffer.from("WEBP"))
  );
}

export interface OptimizedVariant {
  kind: ImageVariantKind;
  bytes: Buffer;
  mimeType: "image/webp";
  width: number;
  height: number;
  sizeBytes: number;
  checksumSha256: string;
}

export async function optimizeImage(
  bytes: Buffer,
  expectedMime: string,
): Promise<{ width: number; height: number; variants: OptimizedVariant[] }> {
  if (bytes.length < 1 || bytes.length > MAX_IMAGE_BYTES || !matchesSignature(bytes, expectedMime))
    throw new ImageProcessingError();
  try {
    const input = sharp(bytes, {
      failOn: "warning",
      limitInputPixels: MAX_IMAGE_PIXELS,
      sequentialRead: true,
    });
    const meta = await input.metadata();
    if (
      !meta.format ||
      mimeByFormat[meta.format] !== expectedMime ||
      (meta.pages ?? 1) !== 1 ||
      !meta.width ||
      !meta.height ||
      meta.width > MAX_IMAGE_EDGE ||
      meta.height > MAX_IMAGE_EDGE ||
      meta.width * meta.height > MAX_IMAGE_PIXELS
    )
      throw new ImageProcessingError();
    if (meta.format === "png") rejectAnimatedPng(bytes);
    // Full decode once; raw oriented sRGB pixels contain no source metadata.
    const decoded = await input
      .autoOrient()
      .toColourspace("srgb")
      .ensureAlpha()
      .raw()
      .timeout({ seconds: 15 })
      .toBuffer({ resolveWithObject: true });
    const { width, height, channels } = decoded.info;
    if (
      channels !== 4 ||
      width * height > MAX_IMAGE_PIXELS ||
      decoded.data.length !== width * height * channels
    )
      throw new ImageProcessingError();
    const variants: OptimizedVariant[] = [];
    for (const spec of IMAGE_VARIANTS) {
      const { data, info } = await sharp(decoded.data, {
        raw: { width, height, channels },
        limitInputPixels: MAX_IMAGE_PIXELS,
      })
        .resize({
          width: spec.maxEdge,
          height: spec.maxEdge,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: spec.quality })
        .timeout({ seconds: 15 })
        .toBuffer({ resolveWithObject: true });
      if (
        data.length === 0 ||
        data.length > MAX_IMAGE_BYTES ||
        info.width > spec.maxEdge ||
        info.height > spec.maxEdge
      )
        throw new ImageProcessingError();
      variants.push({
        kind: spec.kind,
        bytes: data,
        mimeType: "image/webp",
        width: info.width,
        height: info.height,
        sizeBytes: data.length,
        checksumSha256: createHash("sha256").update(data).digest("hex"),
      });
    }
    return { width, height, variants };
  } catch {
    throw new ImageProcessingError();
  }
}
