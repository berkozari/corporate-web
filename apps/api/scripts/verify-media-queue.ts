import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import sharp from "sharp";
import { env } from "../src/config/env.js";
import { parseStorageConfig, assertLocalStorage } from "../src/config/storage.schema.js";
import { createS3Storage } from "../src/lib/storage/s3-storage.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { createMediaIdentity } from "../src/modules/media/media-domain.js";
import {
  createMediaQueue,
  createMediaWorker,
  dispatchMedia,
} from "../src/modules/media/media-queue.js";
import { claimProcessing, releaseProcessing } from "../src/modules/media/media-processing-lease.js";
import { mediaJobId } from "../src/modules/media/media-job.js";

let passed = 0;
function check(label: string) {
  passed++;
  console.log(`[MEDIA_QUEUE] PASS: ${label}`);
}
async function main() {
  const db = new URL(env.DATABASE_URL);
  const redis = new URL(env.REDIS_URL);
  assert.ok(
    env.NODE_ENV !== "production" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(db.hostname) &&
      db.port === "5435" &&
      ["/corporate_web", "/corporate_web_test"].includes(db.pathname),
    "Local database required",
  );
  assert.ok(
    redis.protocol === "redis:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(redis.hostname) &&
      redis.port === "6382",
    "Local Redis required",
  );
  const config = parseStorageConfig();
  assertLocalStorage(config);
  const storage = createS3Storage(config);
  const name = `media-smoke-${randomUUID()}`;
  const queue = createMediaQueue(env.REDIS_URL, name);
  let worker: ReturnType<typeof createMediaWorker> | undefined;
  const fixtures: ReturnType<typeof createMediaIdentity>[] = [];
  const keys = new Set<string>();
  const bytes = await sharp({
    create: { width: 640, height: 480, channels: 3, background: "blue" },
  })
    .png()
    .toBuffer();
  async function fixture(body = bytes) {
    const identity = createMediaIdentity();
    await prisma.mediaAsset.create({
      data: {
        ...identity,
        kind: "IMAGE",
        status: "UPLOADED",
        originalFilename: "queue-fixture.png",
        expectedMimeType: "image/png",
        expectedSizeBytes: BigInt(body.length),
        mimeType: "image/png",
        sizeBytes: BigInt(body.length),
        checksumSha256: createHash("sha256").update(body).digest("hex"),
        uploadExpiresAt: new Date(Date.now() + 60_000),
      },
    });
    fixtures.push(identity);
    keys.add(identity.storageKey);
    await storage.put(identity.storageKey, body, "image/png");
    return identity;
  }
  const failures = new Map<string, number>();
  const expireDuringPut = new Set<string>();
  const staleKeys = new Set<string>();
  const tracked = {
    ...storage,
    async get(key: string, signal?: AbortSignal) {
      const remaining = failures.get(key) ?? 0;
      if (remaining > 0) {
        failures.set(key, remaining - 1);
        throw new Error("Injected transient storage failure");
      }
      return storage.get(key, signal);
    },
    async put(key: string, body: Uint8Array, mime: string) {
      keys.add(key);
      await storage.put(key, body, mime);
      const id = key.split("/")[2];
      if (key.startsWith("media/variants/") && id && expireDuringPut.delete(id)) {
        staleKeys.add(key);
        await prisma.mediaAsset.update({
          where: { id },
          data: { processingLeaseUntil: new Date(Date.now() - 1000) },
        });
      }
    },
  };
  async function waitFor(id: string, status: string) {
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      await dispatchMedia(queue, [id]);
      const asset = await prisma.mediaAsset.findUniqueOrThrow({
        where: { id },
        include: { variants: true },
      });
      if (asset.status === status) return asset;
      await sleep(250);
    }
    throw new Error("Processing deadline exceeded");
  }
  try {
    await connectDatabase();
    await storage.checkBucket();
    await queue.waitUntilReady();
    const good = await fixture();
    await dispatchMedia(queue, [good.id]);
    await dispatchMedia(queue, [good.id]);
    assert.equal(await queue.getWaitingCount(), 1);
    assert.ok(await queue.getJob(mediaJobId({ assetId: good.id, generation: 0 })));
    check("Repeated dispatch deduplicates pending job");
    worker = createMediaWorker(env.REDIS_URL, tracked, name);
    const ready = await waitFor(good.id, "READY");
    assert.equal(ready.processingAttempts, 1);
    assert.equal(ready.variants.length, 3);
    assert.equal(ready.processingToken, null);
    check("Real worker publishes three variants atomically");
    assert.equal(await dispatchMedia(queue, [good.id]), 0);
    assert.equal(await prisma.mediaVariant.count({ where: { mediaAssetId: good.id } }), 3);
    check("READY is not redispatched");
    const retry = await fixture();
    failures.set(retry.storageKey, 1);
    const retried = await waitFor(retry.id, "READY");
    assert.equal(retried.processingAttempts, 2);
    check("Transient failure retries after durable backoff");
    const bad = await fixture(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const failed = await waitFor(bad.id, "FAILED");
    assert.equal(failed.processingAttempts, 1);
    assert.equal(failed.variants.length, 0);
    check("Invalid image fails permanently");
    const crashed = await fixture();
    const first = await claimProcessing(crashed.id, 0);
    assert.ok(first);
    assert.equal(await claimProcessing(crashed.id, 0), null);
    await prisma.mediaAsset.update({
      where: { id: crashed.id },
      data: { processingLeaseUntil: new Date(Date.now() - 1000) },
    });
    const second = await claimProcessing(crashed.id, 1);
    assert.ok(second);
    assert.notEqual(first.token, second.token);
    assert.equal(await releaseProcessing(crashed.id, first.token, first.attempt, false), "skipped");
    assert.equal(
      (await prisma.mediaAsset.findUniqueOrThrow({ where: { id: crashed.id } })).processingToken,
      second.token,
    );
    check("Expired claim replaced; stale token cannot change state");
    await prisma.mediaAsset.update({
      where: { id: crashed.id },
      data: { processingLeaseUntil: new Date(Date.now() - 1000) },
    });
    const recovered = await waitFor(crashed.id, "READY");
    assert.equal(recovered.processingAttempts, 3);
    assert.equal(recovered.variants.length, 3);
    check("Dispatcher recovers abandoned processing lease");
    const stale = await fixture();
    expireDuringPut.add(stale.id);
    const fenced = await waitFor(stale.id, "READY");
    assert.equal(fenced.processingAttempts, 2);
    assert.equal(fenced.variants.length, 3);
    assert.ok(
      staleKeys.size > 0 && fenced.variants.every((variant) => !staleKeys.has(variant.storageKey)),
    );
    check("Expired publication is fenced; replacement owns all variants");
    const exhausted = await fixture();
    failures.set(exhausted.storageKey, 3);
    const terminal = await waitFor(exhausted.id, "FAILED");
    assert.equal(terminal.processingAttempts, 3);
    assert.equal(terminal.variants.length, 0);
    await storage.head(exhausted.storageKey);
    assert.equal(await dispatchMedia(queue, [exhausted.id]), 0);
    check("Retry budget exhausted; original retained");
    assert.equal(passed, 9);
    console.log(`[MEDIA_QUEUE] ${passed}/9 checks passed`);
  } finally {
    try {
      await worker?.close();
      try {
        await queue.obliterate({ force: true });
      } finally {
        await queue.close();
      }
      for (const key of keys) await storage.delete(key);
      for (const fixture of fixtures) {
        await prisma.mediaVariant.deleteMany({ where: { mediaAssetId: fixture.id } });
        await prisma.mediaAsset.deleteMany({ where: { id: fixture.id } });
      }
    } finally {
      storage.close();
      await disconnectDatabase();
    }
  }
}
void main().catch(() => {
  console.error("[MEDIA_QUEUE] FAIL: check or cleanup failed");
  process.exitCode = 1;
});
