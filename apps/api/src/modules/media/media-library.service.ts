import { createPaginationMeta } from "../../utils/pagination.js";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  mediaAssetSchema,
  mediaListQuerySchema,
  mediaMetadataRequestSchema,
  type MediaAssetData,
  type MediaListQuery,
  type MediaVariantKind,
} from "@corporate-web/contracts";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { parseStorageConfig } from "../../config/storage.schema.js";
import { assertStorageKey, createS3Client } from "../../lib/storage/s3-storage.js";
import { AppError } from "../../utils/app-error.js";
import { MediaRepository } from "./media-repository.js";

const select = {
  id: true,
  originalFilename: true,
  kind: true,
  status: true,
  mimeType: true,
  sizeBytes: true,
  expectedMimeType: true,
  expectedSizeBytes: true,
  checksumSha256: true,
  width: true,
  height: true,
  title: true,
  altText: true,
  createdAt: true,
  updatedAt: true,
  uploadExpiresAt: true,
  variants: {
    select: {
      id: true,
      kind: true,
      mimeType: true,
      sizeBytes: true,
      width: true,
      height: true,
      checksumSha256: true,
      createdAt: true,
    },
    orderBy: { kind: "asc" },
  },
} satisfies Prisma.MediaAssetSelect;
type SelectedMedia = Prisma.MediaAssetGetPayload<{ select: typeof select }>;
const visible: Prisma.MediaAssetWhereInput = { status: { notIn: ["DELETING", "DELETED"] } };
export const MEDIA_PREVIEW_TTL_SECONDS = 60;
function missing(): AppError {
  return new AppError("Media asset not found", 404, "NOT_FOUND");
}
function safeBytes(value: bigint): number {
  if (value < 1n || value > BigInt(Number.MAX_SAFE_INTEGER))
    throw new AppError("Invalid media size", 500, "INTERNAL_ERROR");
  return Number(value);
}
export function serializeMedia(asset: SelectedMedia): MediaAssetData {
  return mediaAssetSchema.parse({
    ...asset,
    sizeBytes: asset.sizeBytes === null ? null : safeBytes(asset.sizeBytes),
    expectedSizeBytes: safeBytes(asset.expectedSizeBytes),
    createdAt: asset.createdAt.toISOString(),
    updatedAt: asset.updatedAt.toISOString(),
    uploadExpiresAt: asset.uploadExpiresAt.toISOString(),
    variants: asset.variants.map((variant) => ({
      ...variant,
      sizeBytes: safeBytes(variant.sizeBytes),
      createdAt: variant.createdAt.toISOString(),
    })),
  });
}
export function mediaListWhere(query: MediaListQuery): Prisma.MediaAssetWhereInput {
  // Prisma contains uses SQL LIKE; escape wildcards to preserve literal search.
  const search = query.search?.replace(/[\\%_]/g, (character) => `\\${character}`);
  return {
    AND: [
      visible,
      ...(query.status ? [{ status: query.status }] : []),
      ...(query.kind ? [{ kind: query.kind }] : []),
      ...(search
        ? [
            {
              OR: [
                { originalFilename: { contains: search, mode: "insensitive" as const } },
                { title: { contains: search, mode: "insensitive" as const } },
                { altText: { contains: search, mode: "insensitive" as const } },
              ],
            },
          ]
        : []),
    ],
  };
}
export async function listMedia(input: unknown) {
  const query = mediaListQuerySchema.parse(input);
  const where = mediaListWhere(query);
  const [total, records] = await prisma.$transaction(
    [
      prisma.mediaAsset.count({ where }),
      prisma.mediaAsset.findMany({
        where,
        select,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ [query.sortBy]: query.sortOrder }, { id: "asc" }],
      }),
    ],
    { isolationLevel: "RepeatableRead" },
  );
  return { items: records.map(serializeMedia), pagination: createPaginationMeta(query, total) };
}
export async function getMedia(id: string): Promise<MediaAssetData> {
  const asset = await prisma.mediaAsset.findFirst({ where: { id, ...visible }, select });
  if (!asset) throw missing();
  return serializeMedia(asset);
}
export async function updateMediaMetadata(id: string, input: unknown): Promise<MediaAssetData> {
  const data = mediaMetadataRequestSchema.parse(input);
  if (!(await new MediaRepository().updateMetadata(id, data))) {
    await getMedia(id); // Preserve 404 for hidden or missing records.
    throw new AppError(
      "Media metadata cannot be updated in this state",
      409,
      "MEDIA_STATE_CONFLICT",
    );
  }
  return getMedia(id);
}
export async function getMediaPreview(id: string, kind: MediaVariantKind) {
  const asset = await prisma.mediaAsset.findFirst({
    where: { id, ...visible },
    select: {
      status: true,
      variants: { where: { kind }, select: { id: true, storageKey: true, mimeType: true } },
    },
  });
  if (!asset) throw missing();
  if (asset.status !== "READY")
    throw new AppError("Media is not ready", 409, "MEDIA_STATE_CONFLICT");
  const variant = asset.variants[0];
  if (!variant) throw missing();
  try {
    assertStorageKey(variant.storageKey);
    if (
      variant.mimeType !== "image/webp" ||
      variant.storageKey !== `media/variants/${id}/${variant.id}.webp`
    )
      throw new Error("Invalid preview identity");
    const config = parseStorageConfig();
    const client = createS3Client(config);
    try {
      const expiresAt = new Date(Date.now() + MEDIA_PREVIEW_TTL_SECONDS * 1000).toISOString();
      const url = await getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket: config.S3_BUCKET,
          Key: variant.storageKey,
          ResponseContentType: "image/webp",
          ResponseContentDisposition: "inline",
          ResponseCacheControl: "private, no-store",
        }),
        { expiresIn: MEDIA_PREVIEW_TTL_SECONDS },
      );
      return { id, variant: kind, url, expiresAt };
    } finally {
      client.destroy();
    }
  } catch {
    throw new AppError("Storage temporarily unavailable", 503, "SERVICE_UNAVAILABLE");
  }
}
