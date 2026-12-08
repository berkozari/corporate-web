import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { env } from "../src/config/env.js";
import { parseStorageConfig, assertLocalStorage } from "../src/config/storage.schema.js";
import { createS3Storage } from "../src/lib/storage/s3-storage.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { createMediaIdentity } from "../src/modules/media/media-domain.js";
import { processImageAsset } from "../src/modules/media/image-processing.service.js";
import { readUploadSnapshot } from "../src/modules/media/upload.service.js";

let passed = 0;
function check(label: string) {
  passed++;
  console.log(`[IMAGE_PROCESSING] PASS: ${label}`);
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
  const objects = new Set<string>();
  const trackedStorage = {
    get: storage.get,
    delete: storage.delete,
    async put(key: string, bytes: Uint8Array, mime: string) {
      objects.add(key);
      await storage.put(key, bytes, mime);
    },
  };
  async function fixture(
    bytes: Buffer,
    checksum = createHash("sha256").update(bytes).digest("hex"),
  ) {
    const identity = createMediaIdentity();
    await prisma.mediaAsset.create({
      data: {
        ...identity,
        kind: "IMAGE",
        status: "UPLOADED",
        originalFilename: "processor-fixture.png",
        expectedMimeType: "image/png",
        expectedSizeBytes: BigInt(bytes.length),
        mimeType: "image/png",
        sizeBytes: BigInt(bytes.length),
        checksumSha256: checksum,
        uploadExpiresAt: new Date(Date.now() + 60000),
      },
    });
    fixtures.push(identity);
    await trackedStorage.put(identity.storageKey, bytes, "image/png");
    return identity;
  }
  try {
    await connectDatabase();
    await storage.checkBucket();
    const bytes = await sharp({
      create: { width: 1200, height: 800, channels: 3, background: "blue" },
    })
      .png()
      .toBuffer();
    const good = await fixture(bytes);
    const results = await Promise.all([
      processImageAsset(good.id, trackedStorage),
      processImageAsset(good.id, trackedStorage),
    ]);
    assert.equal(results.filter((r) => r === "ready").length, 1);
    assert.equal(results.filter((r) => r === "skipped").length, 1);
    const record = await prisma.mediaAsset.findUniqueOrThrow({
      where: { id: good.id },
      include: { variants: true },
    });
    assert.equal(record.status, "READY");
    assert.deepEqual([record.width, record.height], [1200, 800]);
    assert.equal(record.variants.length, 3);
    check("Single claim and atomic READY publication");
    for (const variant of record.variants) {
      const body = await readUploadSnapshot(
        storage,
        variant.storageKey,
        Number(variant.sizeBytes),
        variant.mimeType,
      );
      const meta = await sharp(body).metadata();
      assert.deepEqual([meta.width, meta.height], [variant.width, variant.height]);
      assert.equal(meta.format, "webp");
      assert.equal(createHash("sha256").update(body).digest("hex"), variant.checksumSha256);
    }
    check("Three persisted variants match stored bytes");
    assert.equal(await processImageAsset(good.id, trackedStorage), "skipped");
    assert.equal(await prisma.mediaVariant.count({ where: { mediaAssetId: good.id } }), 3);
    check("Reprocessing READY is skipped");
    const original = await readUploadSnapshot(storage, good.storageKey, bytes.length, "image/png");
    assert.ok(original.equals(bytes));
    check("Original bytes preserved");
    const bad = await fixture(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    await assert.rejects(processImageAsset(bad.id, trackedStorage));
    assert.equal(
      (await prisma.mediaAsset.findUniqueOrThrow({ where: { id: bad.id } })).status,
      "FAILED",
    );
    assert.equal(await prisma.mediaVariant.count({ where: { mediaAssetId: bad.id } }), 0);
    await storage.head(bad.storageKey);
    check("Invalid decode fails without deleting original");
    const mismatched = await fixture(bytes, "a".repeat(64));
    await assert.rejects(processImageAsset(mismatched.id, trackedStorage));
    assert.equal(
      (await prisma.mediaAsset.findUniqueOrThrow({ where: { id: mismatched.id } })).status,
      "FAILED",
    );
    assert.equal(await prisma.mediaVariant.count({ where: { mediaAssetId: mismatched.id } }), 0);
    check("Checksum mismatch rejected");
    const partial = await fixture(bytes);
    const before = new Set(objects);
    let writes = 0;
    await assert.rejects(
      processImageAsset(partial.id, {
        ...trackedStorage,
        async put(key, body, mime) {
          await trackedStorage.put(key, body, mime);
          if (++writes === 2) throw new Error("Injected post-write failure");
        },
      }),
    );
    assert.equal(
      (await prisma.mediaAsset.findUniqueOrThrow({ where: { id: partial.id } })).status,
      "FAILED",
    );
    assert.equal(await prisma.mediaVariant.count({ where: { mediaAssetId: partial.id } }), 0);
    for (const key of objects)
      if (!before.has(key)) await assert.rejects(storage.head(key), { code: "STORAGE_NOT_FOUND" });
    await storage.head(partial.storageKey);
    check("Partial writes removed, original retained");
  } finally {
    try {
      // Delete only keys and records created by this smoke test.
      for (const key of objects) await storage.delete(key);
      for (const fixture of fixtures) {
        await prisma.mediaVariant.deleteMany({ where: { mediaAssetId: fixture.id } });
        await prisma.mediaAsset.deleteMany({ where: { id: fixture.id } });
      }
    } finally {
      storage.close();
      await disconnectDatabase();
    }
  }
  assert.equal(passed, 7);
  console.log(`[IMAGE_PROCESSING] ${passed}/7 checks passed`);
}
void main().catch(() => {
  console.error("[IMAGE_PROCESSING] FAIL: check or cleanup failed");
  process.exitCode = 1;
});
