import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { z } from "zod";
import { publicPageParamsSchema, type PageBlockContent } from "@corporate-web/contracts";
import { prisma } from "../../lib/prisma.js";
import { parseStorageConfig } from "../../config/storage.schema.js";
import { createS3Storage } from "../../lib/storage/s3-storage.js";
import { AppError } from "../../utils/app-error.js";
import { PublicPageRepository } from "./public-page.repository.js";

export const publicPageMediaParamsSchema = publicPageParamsSchema.extend({ mediaId: z.uuidv4() });
const maxBytes = 8 * 1024 * 1024;

function missing(): never {
  throw new AppError("Media not found", 404, "NOT_FOUND");
}

export function hasPublicImage(blocks: PageBlockContent[], id: string): boolean {
  return blocks.some((block) => {
    if (block.type === "IMAGE") return block.data.mediaId === id;
    if (block.type === "GALLERY") return block.data.images.some((image) => image.mediaId === id);
    return false;
  });
}

export async function readPublicPageMedia(input: unknown): Promise<Buffer> {
  const params = publicPageMediaParamsSchema.safeParse(input);
  if (!params.success) return missing();
  const { locale, slug } = params.data;
  const id = params.data.mediaId.toLowerCase();
  const page = await new PublicPageRepository(prisma).resolve(locale, slug);
  if (!page || !hasPublicImage(page.blocks, id)) return missing();
  const variant = await prisma.mediaVariant.findFirst({
    where: { mediaAssetId: id, kind: "MEDIUM", mediaAsset: { status: "READY", kind: "IMAGE" } },
    select: { id: true, storageKey: true, mimeType: true, sizeBytes: true, checksumSha256: true },
  });
  if (!variant) return missing();
  if (
    variant.mimeType !== "image/webp" ||
    variant.storageKey !== `media/variants/${id}/${variant.id}.webp` ||
    variant.sizeBytes < 1n ||
    variant.sizeBytes > BigInt(maxBytes) ||
    !/^[a-f0-9]{64}$/.test(variant.checksumSha256)
  )
    throw new AppError("Media unavailable", 503, "SERVICE_UNAVAILABLE");
  try {
    const storage = createS3Storage(parseStorageConfig());
    let stream: Readable | undefined;
    try {
      const object = await storage.get(variant.storageKey);
      if (!(object.body instanceof Readable)) throw new Error("Unexpected storage stream");
      stream = object.body;
      if (object.mimeType !== "image/webp" || object.sizeBytes !== Number(variant.sizeBytes))
        throw new Error("Unexpected storage metadata");
      const chunks: Buffer[] = [];
      let length = 0;
      for await (const chunk of stream) {
        if (!Buffer.isBuffer(chunk)) throw new Error("Unexpected storage chunk");
        length += chunk.length;
        if (length > Number(variant.sizeBytes) || length > maxBytes)
          throw new Error("Media too large");
        chunks.push(chunk);
      }
      const bytes = Buffer.concat(chunks);
      if (
        length !== Number(variant.sizeBytes) ||
        bytes.subarray(0, 4).toString("ascii") !== "RIFF" ||
        bytes.subarray(8, 12).toString("ascii") !== "WEBP" ||
        createHash("sha256").update(bytes).digest("hex") !== variant.checksumSha256
      )
        throw new Error("Media integrity failure");
      return bytes;
    } finally {
      stream?.destroy();
      storage.close();
    }
  } catch {
    throw new AppError("Media temporarily unavailable", 503, "SERVICE_UNAVAILABLE");
  }
}
