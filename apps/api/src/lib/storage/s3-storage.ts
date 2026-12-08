import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
  CreateBucketCommand,
  type GetObjectCommandOutput,
} from "@aws-sdk/client-s3";
import { Readable, addAbortSignal } from "node:stream";
import type { StorageConfig } from "../../config/storage.schema.js";
import { normalizeStorageError, StorageError } from "./storage-error.js";

const keyPattern =
  /^media\/(staging|originals)\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const variantKeyPattern =
  /^media\/variants\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.webp$/;
export function assertStorageKey(key: string): void {
  if ((!keyPattern.test(key) && !variantKeyPattern.test(key)) || /[\r\n]/.test(key))
    throw new StorageError("STORAGE_INVALID_INPUT");
}

export function createS3Client(config: StorageConfig): S3Client {
  return new S3Client({
    endpoint: config.S3_ENDPOINT,
    region: config.S3_REGION,
    credentials: { accessKeyId: config.S3_ACCESS_KEY, secretAccessKey: config.S3_SECRET_KEY },
    forcePathStyle: config.S3_FORCE_PATH_STYLE,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    maxAttempts: 1,
  });
}

async function execute<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw normalizeStorageError(error);
  }
}

export interface ObjectStorage {
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  head(key: string): Promise<{
    sizeBytes: number | undefined;
    mimeType: string | undefined;
    etag: string | undefined;
  }>;
  get(
    key: string,
    signal?: AbortSignal,
  ): Promise<{
    body: NonNullable<GetObjectCommandOutput["Body"]>;
    sizeBytes: number | undefined;
    mimeType: string | undefined;
  }>;
  delete(key: string): Promise<void>;
  checkBucket(): Promise<void>;
  close(): void;
}

export function createS3Storage(
  config: StorageConfig,
  client = createS3Client(config),
): ObjectStorage {
  const Bucket = config.S3_BUCKET;
  const options = () => ({ abortSignal: AbortSignal.timeout(15_000) });
  return {
    async put(key: string, body: Uint8Array, contentType: string): Promise<void> {
      assertStorageKey(key);
      // Internal bounded writes only; public upload limits are defined separately.
      if (
        body.byteLength === 0 ||
        body.byteLength > 8 * 1024 * 1024 ||
        !/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(contentType)
      )
        throw new StorageError("STORAGE_INVALID_INPUT");
      await execute(() =>
        client.send(
          new PutObjectCommand({
            Bucket,
            Key: key,
            Body: body,
            ContentType: contentType,
            ContentLength: body.byteLength,
          }),
          options(),
        ),
      );
    },
    async head(key: string) {
      assertStorageKey(key);
      const result = await execute(() =>
        client.send(new HeadObjectCommand({ Bucket, Key: key }), options()),
      );
      return { sizeBytes: result.ContentLength, mimeType: result.ContentType, etag: result.ETag };
    },
    async get(key: string, signal: AbortSignal = AbortSignal.timeout(15_000)) {
      assertStorageKey(key);
      const result = await execute(() =>
        client.send(new GetObjectCommand({ Bucket, Key: key }), { abortSignal: signal }),
      );
      if (!result.Body) throw new StorageError("STORAGE_FAILURE");
      if (result.Body instanceof Readable) addAbortSignal(signal, result.Body);
      return { body: result.Body, sizeBytes: result.ContentLength, mimeType: result.ContentType };
    },
    async delete(key: string): Promise<void> {
      assertStorageKey(key);
      await execute(() => client.send(new DeleteObjectCommand({ Bucket, Key: key }), options()));
    },
    async checkBucket(): Promise<void> {
      await execute(() => client.send(new HeadBucketCommand({ Bucket }), options()));
    },
    close(): void {
      client.destroy();
    },
  };
}

export async function initializeStorageBucket(
  config: StorageConfig,
  client: S3Client,
): Promise<"created" | "exists"> {
  const Bucket = config.S3_BUCKET;
  const options = () => ({ abortSignal: AbortSignal.timeout(15_000) });
  try {
    await execute(() => client.send(new HeadBucketCommand({ Bucket }), options()));
    return "exists";
  } catch (error) {
    if (!(error instanceof StorageError) || error.code !== "STORAGE_NOT_FOUND") throw error;
  }
  // No public ACL or policy is requested. Local initialization uses us-east-1.
  if (config.S3_REGION !== "us-east-1") throw new StorageError("STORAGE_INVALID_INPUT");
  await execute(() => client.send(new CreateBucketCommand({ Bucket }), options()));
  await execute(() => client.send(new HeadBucketCommand({ Bucket }), options()));
  return "created";
}
