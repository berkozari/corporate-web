import { GetObjectCommand, PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { Readable, addAbortSignal } from "node:stream";
import { CAREER_CV_MAX_BYTES } from "@corporate-web/contracts";
import { parseStorageConfig } from "../../config/storage.schema.js";
import { createS3Client } from "../../lib/storage/s3-storage.js";
import { AppError } from "../../utils/app-error.js";
import { assertPdfEnvelope, cvChecksum, cvStorageKey } from "./career-cv.js";
const unavailable = () =>
  new AppError("CV storage temporarily unavailable", 503, "SERVICE_UNAVAILABLE");
export async function putCareerCv(id: string, bytes: Buffer): Promise<void> {
  const Key = cvStorageKey(id);
  assertPdfEnvelope(bytes);
  try {
    const config = parseStorageConfig();
    const client = createS3Client(config);
    try {
      await client.send(
        new PutObjectCommand({
          Bucket: config.S3_BUCKET,
          Key,
          Body: bytes,
          ContentType: "application/pdf",
          ContentLength: bytes.length,
          IfNoneMatch: "*",
        }),
        { abortSignal: AbortSignal.timeout(15000) },
      );
    } finally {
      client.destroy();
    }
  } catch {
    throw unavailable();
  }
}
// Only use for an object whose database transaction is known to have rolled back, or test fixtures.
export async function deleteCareerCv(id: string): Promise<void> {
  const Key = cvStorageKey(id);
  const config = parseStorageConfig();
  const client = createS3Client(config);
  try {
    await client.send(new DeleteObjectCommand({ Bucket: config.S3_BUCKET, Key }), {
      abortSignal: AbortSignal.timeout(15000),
    });
  } finally {
    client.destroy();
  }
}
type CvRow = {
  id: string;
  storageKey: string;
  status: string;
  scannedAt: Date | null;
  mimeType: string;
  sizeBytes: number;
  checksumSha256: string;
};
export async function readCleanCareerCv(row: CvRow): Promise<Buffer> {
  if (row.status !== "CLEAN" || row.scannedAt === null)
    throw new AppError("CV is not available for download", 409, "CAREER_CV_NOT_CLEAN");
  return readVerifiedCareerCv(row);
}
// Trusted operator scanner only; never call from an HTTP route.
export async function readQuarantinedCareerCv(row: CvRow): Promise<Buffer> {
  if (row.status !== "QUARANTINED" || row.scannedAt !== null)
    throw new AppError("CV is not quarantined", 409, "CAREER_CV_NOT_QUARANTINED");
  return readVerifiedCareerCv(row);
}
async function readVerifiedCareerCv(row: CvRow): Promise<Buffer> {
  try {
    const Key = cvStorageKey(row.id);
    if (
      Key !== row.storageKey ||
      row.mimeType !== "application/pdf" ||
      row.sizeBytes < 1 ||
      row.sizeBytes > CAREER_CV_MAX_BYTES ||
      !/^[a-f0-9]{64}$/.test(row.checksumSha256)
    )
      throw unavailable();
    const config = parseStorageConfig();
    const client = createS3Client(config);
    let stream: Readable | undefined;
    try {
      const signal = AbortSignal.timeout(15000);
      const object = await client.send(new GetObjectCommand({ Bucket: config.S3_BUCKET, Key }), {
        abortSignal: signal,
      });
      if (!(object.Body instanceof Readable)) throw unavailable();
      stream = object.Body;
      addAbortSignal(signal, stream);
      if (object.ContentType !== "application/pdf" || object.ContentLength !== row.sizeBytes)
        throw unavailable();
      let length = 0;
      const chunks: Buffer[] = [];
      for await (const chunk of stream) {
        if (!Buffer.isBuffer(chunk)) throw unavailable();
        length += chunk.length;
        if (length > row.sizeBytes) throw unavailable();
        chunks.push(chunk);
      }
      const bytes = Buffer.concat(chunks);
      if (length !== row.sizeBytes || cvChecksum(bytes) !== row.checksumSha256) throw unavailable();
      assertPdfEnvelope(bytes);
      return bytes;
    } finally {
      stream?.destroy();
      client.destroy();
    }
  } catch {
    throw unavailable();
  }
}
