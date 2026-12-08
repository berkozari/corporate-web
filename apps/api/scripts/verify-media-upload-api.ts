import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import request from "supertest";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";
import { parseStorageConfig, assertLocalStorage } from "../src/config/storage.schema.js";
import { createS3Storage } from "../src/lib/storage/s3-storage.js";
import { readUploadSnapshot } from "../src/modules/media/upload.service.js";
let passed = 0;
function check(label: string) {
  passed++;
  console.log(`[MEDIA_UPLOAD_API] PASS: ${label}`);
}
async function main() {
  const db = new URL(env.DATABASE_URL);
  assert.ok(
    env.NODE_ENV !== "production" &&
      ["127.0.0.1", "localhost", "[::1]"].includes(db.hostname) &&
      db.port === "5435" &&
      ["/corporate_web", "/corporate_web_test"].includes(db.pathname),
    "Local database required",
  );
  const config = parseStorageConfig();
  assertLocalStorage(config);
  const storage = createS3Storage(config);
  const users: string[] = [];
  try {
    await connectDatabase();
    const passwordHash = await hashPassword(randomUUID());
    async function fixture(role: "ADMIN" | "EDITOR") {
      const user = await prisma.user.create({
        data: {
          email: `media-smoke-${randomUUID()}@example.invalid`,
          displayName: "Media Smoke",
          passwordHash,
          role,
        },
      });
      users.push(user.id);
      const credential = generateRefreshToken();
      const session = await prisma.authSession.create({
        data: {
          userId: user.id,
          refreshTokenHash: credential.tokenHash,
          expiresAt: new Date(Date.now() + 600000),
        },
      });
      const access = await signAccessToken({
        userId: user.id,
        sessionId: session.id,
        sessionExpiresAt: session.expiresAt,
      });
      return { id: user.id, header: `Bearer ${access.token}` };
    }
    const owner = await fixture("ADMIN");
    const foreign = await fixture("ADMIN");
    const editor = await fixture("EDITOR");
    const app = createApp();
    const endpoint = "/api/v1/admin/media/uploads";
    const bytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aOZkAAAAASUVORK5CYII=",
      "base64",
    );
    const input = {
      originalFilename: "fixture.png",
      mimeType: "image/png",
      sizeBytes: bytes.length,
    };
    assert.equal((await request(app).post(endpoint).send(input)).status, 401);
    check("Unauthenticated denied");
    assert.equal(
      (await request(app).post(endpoint).set("Authorization", editor.header).send(input)).status,
      403,
    );
    check("EDITOR denied");
    const created = await request(app)
      .post(endpoint)
      .set("Authorization", owner.header)
      .send(input);
    assert.equal(created.status, 201);
    const id = created.body.data.id as string;
    const url = created.body.data.uploadUrl as string;
    assert.equal(
      (await prisma.mediaAsset.findUniqueOrThrow({ where: { id } })).status,
      "PENDING_UPLOAD",
    );
    check("Create pending asset");
    const complete = (header: string) =>
      request(app).post(`${endpoint}/${id}/complete`).set("Authorization", header);
    assert.equal((await complete(foreign.header)).status, 404);
    check("Foreign owner denied");
    assert.equal((await complete(owner.header)).status, 409);
    check("Missing upload rejected");
    const put = async (payload: Buffer) => {
      const response = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "image/png" },
        body: new Uint8Array(payload),
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      });
      assert.ok(response.ok, "Presigned PUT failed");
      await response.body?.cancel();
    };
    await put(Buffer.alloc(bytes.length, 1));
    assert.equal((await complete(owner.header)).status, 422);
    check("Spoofed content rejected");
    await put(bytes);
    const responses = await Promise.all([complete(owner.header), complete(owner.header)]);
    for (const response of responses) {
      assert.equal(response.status, 200);
      assert.equal(
        response.body.data.checksumSha256,
        createHash("sha256").update(bytes).digest("hex"),
      );
    }
    const asset = await prisma.mediaAsset.findUniqueOrThrow({ where: { id } });
    assert.equal(asset.status, "UPLOADED");
    assert.equal(asset.sizeBytes, BigInt(bytes.length));
    check("Concurrent completion idempotent");
    await put(Buffer.alloc(bytes.length, 2));
    assert.deepEqual(
      await readUploadSnapshot(storage, asset.storageKey, bytes.length, "image/png"),
      bytes,
    );
    check("Verified original immutable via staging URL");
  } finally {
    try {
      const assets = await prisma.mediaAsset.findMany({ where: { uploadedById: { in: users } } });
      for (const asset of assets) {
        await storage.delete(asset.uploadKey);
        await storage.delete(asset.storageKey);
        await prisma.mediaAsset.delete({ where: { id: asset.id } });
      }
      await prisma.user.deleteMany({ where: { id: { in: users } } });
    } finally {
      storage.close();
      await disconnectDatabase();
    }
  }
  console.log(`[MEDIA_UPLOAD_API] ${passed}/8 checks passed`);
}
void main().catch(() => {
  console.error("[MEDIA_UPLOAD_API] FAIL: check or cleanup failed");
  process.exitCode = 1;
});
