import "dotenv/config";
import assert from "node:assert/strict";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { assertLocalStorage, parseStorageConfig } from "../src/config/storage.schema.js";
import { createS3Storage } from "../src/lib/storage/s3-storage.js";
import { StorageError } from "../src/lib/storage/storage-error.js";

let passed = 0;
function check(label: string) {
  console.log(`[STORAGE_SMOKE] PASS: ${label}`);
  passed++;
}
async function main() {
  const config = parseStorageConfig();
  assertLocalStorage(config);
  assert.equal(config.S3_FORCE_PATH_STYLE, true);
  const storage = createS3Storage(config);
  const key = `media/staging/${randomUUID()}`;
  const unsignedKey = `media/staging/${randomUUID()}`;
  const bytes = randomBytes(128);
  const hash = (value: Uint8Array) => createHash("sha256").update(value).digest("hex");
  const url = (objectKey: string) => `${config.S3_ENDPOINT}/${config.S3_BUCKET}/${objectKey}`;
  let writeAttempted = false;
  let unsignedAttempted = false;
  try {
    await storage.checkBucket();
    check("Authenticated bucket access");
    writeAttempted = true;
    await storage.put(key, bytes, "application/octet-stream");
    check("Put object");
    const metadata = await storage.head(key);
    assert.equal(metadata.sizeBytes, bytes.byteLength);
    assert.equal(metadata.mimeType, "application/octet-stream");
    check("Head object metadata");
    const object = await storage.get(key);
    assert.equal(hash(await object.body.transformToByteArray()), hash(bytes));
    check("Get object and SHA-256 round trip");
    const read = await fetch(url(key), { redirect: "manual", signal: AbortSignal.timeout(5000) });
    await read.body?.cancel();
    assert.ok([401, 403, 404].includes(read.status), "Anonymous read must be denied");
    check("Anonymous read denied");
    unsignedAttempted = true;
    const write = await fetch(url(unsignedKey), {
      method: "PUT",
      body: new Uint8Array(bytes),
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    await write.body?.cancel();
    assert.ok([401, 403, 404].includes(write.status), "Anonymous write must be denied");
    check("Anonymous write denied");
    await storage.delete(key);
    check("Delete object");
    await assert.rejects(storage.head(key), { code: "STORAGE_NOT_FOUND" });
    check("Deleted object not found");
  } finally {
    try {
      if (writeAttempted) await storage.delete(key);
    } finally {
      try {
        if (unsignedAttempted) await storage.delete(unsignedKey);
      } finally {
        storage.close();
      }
    }
  }
  console.log(`[STORAGE_SMOKE] ${passed}/8 checks passed`);
}
void main().catch((error: unknown) => {
  console.error(
    "[STORAGE_SMOKE] FAIL",
    error instanceof StorageError ? error.code : "Configuration, assertion or transport error",
    { completedChecks: passed },
  );
  process.exitCode = 1;
});
