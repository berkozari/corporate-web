import assert from "node:assert/strict";
import { env } from "../src/config/env.js";
import { parseStorageConfig, assertLocalStorage } from "../src/config/storage.schema.js";
import { createS3Storage } from "../src/lib/storage/s3-storage.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { createMediaIdentity } from "../src/modules/media/media-domain.js";
import { MediaRepository } from "../src/modules/media/media-repository.js";
import { cleanMediaAsset } from "../src/modules/media/media-cleanup.js";
import { CLEANUP_GRACE_MS } from "../src/modules/media/media-cleanup-policy.js";

let passed = 0;
function check(label: string) {
  passed++;
  console.log(`[MEDIA_LIFECYCLE] PASS: ${label}`);
}

async function main() {
  const db = new URL(env.DATABASE_URL);
  assert.ok(
    env.NODE_ENV !== "production" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(db.hostname) &&
      db.port === "5435" &&
      ["/corporate_web", "/corporate_web_test"].includes(db.pathname),
    "Local database required",
  );
  const config = parseStorageConfig();
  assertLocalStorage(config);
  const storage = createS3Storage(config);
  const fixtures: ReturnType<typeof createMediaIdentity>[] = [];
  const repo = new MediaRepository();
  const now = new Date();
  const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  async function fixture(verified: boolean, expired: boolean) {
    const identity = createMediaIdentity();
    await prisma.mediaAsset.create({
      data: {
        ...identity,
        kind: "IMAGE",
        originalFilename: "lifecycle-fixture.png",
        expectedMimeType: "image/png",
        expectedSizeBytes: BigInt(bytes.length),
        uploadExpiresAt: new Date(now.getTime() + (expired ? -CLEANUP_GRACE_MS - 1000 : 60000)),
        ...(verified
          ? {
              status: "UPLOADED" as const,
              mimeType: "image/png",
              sizeBytes: BigInt(bytes.length),
              checksumSha256: "a".repeat(64),
            }
          : {}),
      },
    });
    fixtures.push(identity);
    await storage.put(identity.uploadKey, bytes, "image/png");
    // Simulate an original written before a failed database commit for pending fixtures.
    await storage.put(identity.storageKey, bytes, "image/png");
    return identity;
  }
  try {
    await connectDatabase();
    await storage.checkBucket();
    const active = await fixture(false, false);
    assert.equal(await cleanMediaAsset(active.id, storage, now), "skipped");
    assert.equal(
      (await prisma.mediaAsset.findUniqueOrThrow({ where: { id: active.id } })).status,
      "PENDING_UPLOAD",
    );
    await storage.head(active.uploadKey);
    check("Active upload is untouched");

    const completed = await fixture(true, true);
    assert.equal(
      await repo.updateMetadata(completed.id, { title: " Example ", altText: " " }),
      true,
    );
    const metadata = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: completed.id } });
    assert.equal(metadata.title, "Example");
    assert.equal(metadata.altText, null);
    assert.equal(await repo.updateMetadata(active.id, { title: "Not allowed" }), false);
    check("Metadata validation and state guard");

    const claims = await Promise.all([
      repo.beginProcessing(completed.id),
      repo.beginProcessing(completed.id),
    ]);
    assert.equal(claims.filter(Boolean).length, 1);
    check("Only one processing claim succeeds");
    assert.equal(await repo.finishProcessing(completed.id, { width: 1, height: 1 }), true);
    assert.equal(await repo.failProcessing(completed.id), false);
    assert.equal(
      (await prisma.mediaAsset.findUniqueOrThrow({ where: { id: completed.id } })).status,
      "READY",
    );
    check("Stale processing failure cannot overwrite READY");

    assert.equal(await cleanMediaAsset(completed.id, storage, now), "staging");
    await assert.rejects(storage.head(completed.uploadKey), { code: "STORAGE_NOT_FOUND" });
    await storage.head(completed.storageKey);
    assert.equal(await cleanMediaAsset(completed.id, storage, now), "skipped");
    check("Completed asset preserves original and records cleanup");

    const failed = await fixture(true, true);
    assert.equal(await repo.beginProcessing(failed.id), true);
    assert.equal(await repo.failProcessing(failed.id), true);
    assert.equal(await repo.finishProcessing(failed.id, { width: 1, height: 1 }), false);
    assert.equal(await cleanMediaAsset(failed.id, storage, now), "staging");
    await storage.head(failed.storageKey);
    check("Failed processing preserves original");

    const abandoned = await fixture(false, true);
    await assert.rejects(
      cleanMediaAsset(
        abandoned.id,
        {
          async delete(key: string) {
            if (key === abandoned.storageKey) throw new Error("Injected storage failure");
            await storage.delete(key);
          },
        },
        now,
      ),
    );
    const deleting = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: abandoned.id } });
    assert.equal(deleting.status, "DELETING");
    assert.equal(deleting.stagingCleanedAt, null);
    assert.equal(deleting.deletedAt, null);
    check("Interrupted cleanup remains retryable");

    const outcomes = await Promise.all([
      cleanMediaAsset(abandoned.id, storage, now),
      cleanMediaAsset(abandoned.id, storage, now),
    ]);
    assert.equal(outcomes.filter((value) => value === "abandoned").length, 1);
    assert.equal(outcomes.filter((value) => value === "skipped").length, 1);
    const deleted = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: abandoned.id } });
    assert.equal(deleted.status, "DELETED");
    assert.ok(deleted.deletedAt && deleted.stagingCleanedAt);
    await assert.rejects(storage.head(abandoned.uploadKey), { code: "STORAGE_NOT_FOUND" });
    await assert.rejects(storage.head(abandoned.storageKey), { code: "STORAGE_NOT_FOUND" });
    check("Retry removes abandoned original and staging exactly once at the state level");
  } finally {
    try {
      for (const fixture of fixtures) {
        await storage.delete(fixture.uploadKey);
        await storage.delete(fixture.storageKey);
        await prisma.mediaAsset.deleteMany({ where: { id: fixture.id } });
      }
    } finally {
      storage.close();
      await disconnectDatabase();
    }
  }
  assert.equal(passed, 8);
  console.log(`[MEDIA_LIFECYCLE] ${passed}/8 checks passed`);
}
void main().catch(() => {
  console.error("[MEDIA_LIFECYCLE] FAIL: check or cleanup failed");
  process.exitCode = 1;
});
