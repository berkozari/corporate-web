import { PutObjectCommand, type S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { StorageConfig } from "../../config/storage.schema.js";
import {
  MAX_UPLOAD_BYTES,
  UPLOAD_TTL_SECONDS,
  uploadMimeSchema,
} from "../../modules/media/upload-validation.js";
import { assertStorageKey } from "./s3-storage.js";
import { StorageError, normalizeStorageError } from "./storage-error.js";

export async function signStagingUpload(
  config: StorageConfig,
  client: S3Client,
  key: string,
  mime: string,
  size: number,
): Promise<string> {
  assertStorageKey(key);
  if (
    !key.startsWith("media/staging/") ||
    !uploadMimeSchema.safeParse(mime).success ||
    !Number.isSafeInteger(size) ||
    size < 1 ||
    size > MAX_UPLOAD_BYTES
  )
    throw new StorageError("STORAGE_INVALID_INPUT");
  try {
    const url = await getSignedUrl(
      client,
      new PutObjectCommand({
        Bucket: config.S3_BUCKET,
        Key: key,
        ContentType: mime,
        ContentLength: size,
      }),
      {
        expiresIn: UPLOAD_TTL_SECONDS,
        signableHeaders: new Set(["content-type", "content-length"]),
      },
    );
    const signed = new URL(url).searchParams.get("X-Amz-SignedHeaders")?.split(";");
    if (!signed?.includes("content-type") || !signed.includes("content-length"))
      throw new StorageError("STORAGE_FAILURE");
    return url;
  } catch (error) {
    throw normalizeStorageError(error);
  }
}
