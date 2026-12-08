import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { prisma } from "../../lib/prisma.js";
import { parseStorageConfig } from "../../config/storage.schema.js";
import {
  createS3Client,
  createS3Storage,
  type ObjectStorage,
} from "../../lib/storage/s3-storage.js";
import { signStagingUpload } from "../../lib/storage/presigned-upload.js";
import { StorageError } from "../../lib/storage/storage-error.js";
import { AppError } from "../../utils/app-error.js";
import { createMediaIdentity } from "./media-domain.js";
import {
  createUploadSchema,
  invalidUpload,
  MAX_UPLOAD_BYTES,
  UPLOAD_TTL_SECONDS,
  verifyUploadBytes,
  type CreateUploadInput,
} from "./upload-validation.js";

export async function readUploadSnapshot(
  storage: Pick<ObjectStorage, "get">,
  key: string,
  expectedSize: number,
  expectedMime: string,
): Promise<Buffer> {
  if (!Number.isSafeInteger(expectedSize) || expectedSize < 1 || expectedSize > MAX_UPLOAD_BYTES)
    throw invalidUpload();
  const result = await storage.get(key);
  const body = result.body;
  if (!(body instanceof Readable)) throw new StorageError("STORAGE_FAILURE");
  try {
    if (result.sizeBytes !== expectedSize || result.mimeType !== expectedMime)
      throw invalidUpload();
    const chunks: Buffer[] = [];
    let length = 0;
    for await (const chunk of body as AsyncIterable<Uint8Array>) {
      const bytes = Buffer.from(chunk);
      length += bytes.length;
      if (length > expectedSize) throw invalidUpload();
      chunks.push(bytes);
    }
    const bytes = Buffer.concat(chunks, length);
    verifyUploadBytes(bytes, expectedSize, expectedMime);
    return bytes;
  } finally {
    body.destroy();
  }
}

function unavailable(): AppError {
  return new AppError("Storage temporarily unavailable", 503, "SERVICE_UNAVAILABLE");
}
function storageFailure(error: unknown): never {
  if (error instanceof AppError) throw error;
  if (error instanceof StorageError && error.code === "STORAGE_NOT_FOUND")
    throw new AppError("Upload not found in storage", 409, "UPLOAD_NOT_FOUND");
  throw unavailable();
}
function openStorage() {
  try {
    const config = parseStorageConfig();
    const client = createS3Client(config);
    return { config, client, storage: createS3Storage(config, client) };
  } catch {
    throw unavailable();
  }
}
export async function initiateUpload(userId: string, input: CreateUploadInput) {
  const validated = createUploadSchema.safeParse(input);
  if (!validated.success) throw invalidUpload();
  const data = validated.data;
  const identity = createMediaIdentity();
  const { config, client, storage } = openStorage();
  const expiresAt = new Date(Date.now() + UPLOAD_TTL_SECONDS * 1000);
  let uploadUrl: string;
  try {
    uploadUrl = await signStagingUpload(
      config,
      client,
      identity.uploadKey,
      data.mimeType,
      data.sizeBytes,
    );
  } catch (error) {
    storageFailure(error);
  } finally {
    storage.close();
  }
  await prisma.mediaAsset.create({
    data: {
      ...identity,
      uploadedById: userId,
      originalFilename: data.originalFilename,
      kind: "IMAGE",
      expectedMimeType: data.mimeType,
      expectedSizeBytes: BigInt(data.sizeBytes),
      uploadExpiresAt: expiresAt,
    },
  });
  return {
    id: identity.id,
    status: "PENDING_UPLOAD" as const,
    uploadUrl,
    expiresAt: expiresAt.toISOString(),
    method: "PUT" as const,
    headers: { "Content-Type": data.mimeType },
    sizeBytes: data.sizeBytes,
  };
}

let activeCompletions = 0;
export async function completeUpload(userId: string, id: string) {
  if (activeCompletions >= 4) throw unavailable();
  activeCompletions++;
  try {
    return await prisma.$transaction(
      async (tx) => {
        // Row lock spans snapshot verification and original write. Only the owner can lock the row.
        const rows = await tx.$queryRaw<
          { id: string }[]
        >`SELECT id FROM media_assets WHERE id = ${id}::uuid AND uploaded_by_id = ${userId}::uuid FOR UPDATE`;
        if (rows.length !== 1) throw new AppError("Media asset not found", 404, "NOT_FOUND");
        const asset = await tx.mediaAsset.findUniqueOrThrow({ where: { id } });
        const summary = (mimeType: string, sizeBytes: bigint, checksumSha256: string) => ({
          id,
          status: "UPLOADED" as const,
          mimeType,
          sizeBytes: Number(sizeBytes),
          checksumSha256,
        });
        if (
          ["UPLOADED", "PROCESSING", "READY", "FAILED"].includes(asset.status) &&
          asset.mimeType &&
          asset.sizeBytes !== null &&
          asset.checksumSha256
        )
          return summary(asset.mimeType, asset.sizeBytes, asset.checksumSha256);
        if (asset.status !== "PENDING_UPLOAD")
          throw new AppError("Upload cannot be completed", 409, "UPLOAD_STATE_CONFLICT");
        if (asset.uploadExpiresAt.getTime() <= Date.now())
          throw new AppError("Upload expired", 409, "UPLOAD_EXPIRED");
        const { storage } = openStorage();
        try {
          const bytes = await readUploadSnapshot(
            storage,
            asset.uploadKey,
            Number(asset.expectedSizeBytes),
            asset.expectedMimeType,
          );
          const checksum = createHash("sha256").update(bytes).digest("hex");
          // Never copy or reread staging after verification.
          await storage.put(asset.storageKey, bytes, asset.expectedMimeType);
          await tx.mediaAsset.update({
            where: { id },
            data: {
              status: "UPLOADED",
              mimeType: asset.expectedMimeType,
              sizeBytes: BigInt(bytes.length),
              checksumSha256: checksum,
            },
          });
          return summary(asset.expectedMimeType, BigInt(bytes.length), checksum);
        } catch (error) {
          storageFailure(error);
        } finally {
          storage.close();
        }
      },
      { maxWait: 5000, timeout: 60_000 },
    );
  } finally {
    activeCompletions--;
  }
}
