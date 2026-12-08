import "dotenv/config";
import assert from "node:assert/strict";
import { parseStorageConfig, assertLocalStorage } from "../src/config/storage.schema.js";
import { createS3Client, createS3Storage } from "../src/lib/storage/s3-storage.js";
import { signStagingUpload } from "../src/lib/storage/presigned-upload.js";
import { createMediaIdentity } from "../src/modules/media/media-domain.js";
import { readUploadSnapshot } from "../src/modules/media/upload.service.js";
async function main() {
  const config = parseStorageConfig();
  assertLocalStorage(config);
  const client = createS3Client(config);
  const storage = createS3Storage(config, client);
  const identity = createMediaIdentity();
  const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1]);
  const replacement = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 2]);
  try {
    const url = await signStagingUpload(
      config,
      client,
      identity.uploadKey,
      "image/png",
      bytes.length,
    );
    const put = (body: Buffer, mime: string) =>
      fetch(url, {
        method: "PUT",
        headers: { "Content-Type": mime },
        body: new Uint8Array(body),
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      });
    let response = await put(bytes, "image/jpeg");
    assert.ok([400, 403].includes(response.status), "MIME mismatch must be rejected by storage");
    await response.body?.cancel();
    console.log("[PRESIGNED_UPLOAD] PASS: signed MIME enforcement");
    response = await put(Buffer.concat([bytes, bytes]), "image/png");
    assert.ok([400, 403].includes(response.status), "Size mismatch must be rejected by storage");
    await response.body?.cancel();
    console.log("[PRESIGNED_UPLOAD] PASS: signed length enforcement");
    response = await put(bytes, "image/png");
    assert.ok(response.ok, "Valid presigned PUT rejected");
    await response.body?.cancel();
    console.log("[PRESIGNED_UPLOAD] PASS: valid PUT");
    const snapshot = await readUploadSnapshot(
      storage,
      identity.uploadKey,
      bytes.length,
      "image/png",
    );
    assert.deepEqual(snapshot, bytes);
    await storage.put(identity.storageKey, snapshot, "image/png");
    response = await put(replacement, "image/png");
    assert.ok(response.ok, "Expected staging URL reusable before expiry");
    await response.body?.cancel();
    assert.deepEqual(
      await readUploadSnapshot(storage, identity.storageKey, bytes.length, "image/png"),
      bytes,
    );
    console.log("[PRESIGNED_UPLOAD] PASS: staging overwrite cannot modify original");
  } finally {
    try {
      await storage.delete(identity.uploadKey);
    } finally {
      try {
        await storage.delete(identity.storageKey);
      } finally {
        storage.close();
      }
    }
  }
  console.log("[PRESIGNED_UPLOAD] 4/4 checks passed");
}
void main().catch(() => {
  console.error("[PRESIGNED_UPLOAD] FAIL: storage signature or snapshot check failed");
  process.exitCode = 1;
});
