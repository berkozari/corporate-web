import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import request from "supertest";
import sharp from "sharp";
import { mediaDeleteResponseSchema } from "@corporate-web/contracts";
import {
  attachMediaReference,
  detachMediaReference,
  finalizeMediaDeletion,
} from "../src/modules/media/media-deletion.js";
import { CLEANUP_GRACE_MS } from "../src/modules/media/media-cleanup-policy.js";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";
import { parseStorageConfig, assertLocalStorage } from "../src/config/storage.schema.js";
import { createS3Storage } from "../src/lib/storage/s3-storage.js";
import { createMediaIdentity } from "../src/modules/media/media-domain.js";
import { processImageAsset } from "../src/modules/media/image-processing.service.js";
let passed = 0;
function check(label: string) {
  passed++;
  console.log(`[MEDIA_DELETION] PASS: ${label}`);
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
  const users: string[] = [];
  const fixtures: ReturnType<typeof createMediaIdentity>[] = [];
  const objects = new Set<string>();
  const tracked = {
    get: storage.get,
    delete: storage.delete,
    async put(key: string, bytes: Uint8Array, mime: string) {
      objects.add(key);
      await storage.put(key, bytes, mime);
    },
  };
  const tag = randomUUID();
  try {
    await connectDatabase();
    await storage.checkBucket();
    const passwordHash = await hashPassword(randomUUID());
    async function user(role: "ADMIN" | "EDITOR" | "AUTHOR") {
      const u = await prisma.user.create({
        data: {
          email: `library-${randomUUID()}@example.invalid`,
          displayName: "Library Smoke",
          passwordHash,
          role,
        },
      });
      users.push(u.id);
      const credential = generateRefreshToken();
      const session = await prisma.authSession.create({
        data: {
          userId: u.id,
          refreshTokenHash: credential.tokenHash,
          expiresAt: new Date(Date.now() + 600000),
        },
      });
      const access = await signAccessToken({
        userId: u.id,
        sessionId: session.id,
        sessionExpiresAt: session.expiresAt,
      });
      return `Bearer ${access.token}`;
    }
    const admin = await user("ADMIN");
    const editor = await user("EDITOR");
    const author = await user("AUTHOR");
    const bytes = await sharp({
      create: { width: 32, height: 20, channels: 3, background: "blue" },
    })
      .png()
      .toBuffer();
    async function fixture(filename: string, ready: boolean) {
      const identity = createMediaIdentity();
      await prisma.mediaAsset.create({
        data: {
          ...identity,
          originalFilename: filename,
          kind: "IMAGE",
          expectedMimeType: "image/png",
          expectedSizeBytes: BigInt(bytes.length),
          uploadExpiresAt: new Date(Date.now() + 60000),
          ...(ready
            ? {
                status: "UPLOADED",
                mimeType: "image/png",
                sizeBytes: BigInt(bytes.length),
                checksumSha256: createHash("sha256").update(bytes).digest("hex"),
              }
            : {}),
        },
      });
      fixtures.push(identity);
      if (ready) {
        await tracked.put(identity.uploadKey, bytes, "image/png");
        await tracked.put(identity.storageKey, bytes, "image/png");
        assert.equal(await processImageAsset(identity.id, tracked), "ready");
      }
      return identity.id;
    }
    const ready = await fixture(`${tag}-ready.png`, true);
    const pending = await fixture(`${tag}-pending.png`, false);
    const app = createApp();
    const endpoint = `/api/v1/admin/media/${ready}`;
    const del = (header = admin, path = endpoint) =>
      request(app).delete(path).set("Authorization", header);
    assert.equal((await request(app).delete(endpoint)).status, 401);
    for (const header of [editor, author]) assert.equal((await del(header)).status, 403);
    check("Authentication and permissions");
    assert.equal((await del(admin, `/api/v1/admin/media/${pending}`)).status, 409);
    assert.equal((await del(admin, `/api/v1/admin/media/${randomUUID()}`)).status, 404);
    check("Pending and missing assets protected");
    await prisma.$transaction((tx) => attachMediaReference(tx, ready, "smoke:hero"));
    await prisma.$transaction((tx) => attachMediaReference(tx, ready, "smoke:hero"));
    assert.equal(await prisma.mediaReference.count({ where: { mediaAssetId: ready } }), 1);
    assert.equal((await del()).status, 409);
    check("Referenced media cannot be deleted");
    await prisma.$transaction((tx) => detachMediaReference(tx, ready, "smoke:hero"));
    const response = await del();
    assert.equal(response.status, 202);
    assert.equal(mediaDeleteResponseSchema.parse(response.body).data.status, "DELETING");
    assert.equal((await del()).status, 202);
    await assert.rejects(
      prisma.$transaction((tx) => attachMediaReference(tx, ready, "smoke:late")),
    );
    assert.equal((await request(app).get(endpoint).set("Authorization", admin)).status, 404);
    assert.equal(
      (await request(app).get(`${endpoint}/preview`).set("Authorization", admin)).status,
      404,
    );
    check("Durable idempotent claim hides asset and prevents new references");
    assert.equal(await finalizeMediaDeletion(ready, storage), false);
    const record = await prisma.mediaAsset.findUniqueOrThrow({
      where: { id: ready },
      include: { variants: true },
    });
    assert.equal(record.variants.length, 3);
    await storage.head(record.storageKey);
    check("Upload expiry and grace period respected");
    const afterGrace = new Date(record.uploadExpiresAt.getTime() + CLEANUP_GRACE_MS + 1000);
    let deletes = 0;
    await assert.rejects(
      finalizeMediaDeletion(
        ready,
        {
          async delete(key) {
            await storage.delete(key);
            if (++deletes === 2) throw new Error("Injected failure");
          },
        },
        afterGrace,
      ),
    );
    assert.equal(
      (await prisma.mediaAsset.findUniqueOrThrow({ where: { id: ready } })).status,
      "DELETING",
    );
    assert.equal(await prisma.mediaVariant.count({ where: { mediaAssetId: ready } }), 3);
    check("Partial storage failure preserves claim and variant keys");
    assert.equal(await finalizeMediaDeletion(ready, storage, afterGrace), true);
    const finished = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: ready } });
    assert.equal(finished.status, "DELETED");
    assert.ok(finished.deletedAt && finished.stagingCleanedAt);
    assert.equal(await prisma.mediaVariant.count({ where: { mediaAssetId: ready } }), 0);
    for (const key of [
      record.storageKey,
      record.uploadKey,
      ...record.variants.map((v) => v.storageKey),
    ])
      await assert.rejects(storage.head(key), { code: "STORAGE_NOT_FOUND" });
    assert.equal(await finalizeMediaDeletion(ready, storage, afterGrace), false);
    assert.equal(mediaDeleteResponseSchema.parse((await del()).body).data.status, "DELETED");
    check("Retry removes known objects and finalizes tombstone");
    const race = await fixture(`${tag}-race.png`, true);
    const [reference, deletion] = await Promise.allSettled([
      prisma.$transaction((tx) => attachMediaReference(tx, race, "smoke:race"), {
        isolationLevel: "ReadCommitted",
      }),
      del(admin, `/api/v1/admin/media/${race}`),
    ]);
    assert.ok(deletion.status === "fulfilled", "Deletion request failed");
    const raced = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: race } });
    const referenceCount = await prisma.mediaReference.count({ where: { mediaAssetId: race } });
    if (reference.status === "fulfilled") {
      assert.equal(deletion.value.status, 409);
      assert.equal(raced.status, "READY");
      assert.equal(referenceCount, 1);
    } else {
      assert.equal(deletion.value.status, 202);
      assert.equal(raced.status, "DELETING");
      assert.equal(referenceCount, 0);
    }
    check("Concurrent reference and deletion serialize safely");
  } finally {
    try {
      for (const key of objects) await storage.delete(key);
      for (const fixture of fixtures) {
        await prisma.mediaReference.deleteMany({ where: { mediaAssetId: fixture.id } });
        await prisma.mediaVariant.deleteMany({ where: { mediaAssetId: fixture.id } });
        await prisma.mediaAsset.deleteMany({ where: { id: fixture.id } });
      }
      await prisma.user.deleteMany({ where: { id: { in: users } } });
    } finally {
      storage.close();
      await disconnectDatabase();
    }
  }
  assert.equal(passed, 8);
  console.log(`[MEDIA_DELETION] ${passed}/8 checks passed`);
}
void main().catch(() => {
  console.error("[MEDIA_DELETION] FAIL: check or cleanup failed");
  process.exitCode = 1;
});
