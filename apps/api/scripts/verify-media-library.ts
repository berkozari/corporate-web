import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import request from "supertest";
import sharp from "sharp";
import {
  mediaListResponseSchema,
  mediaDetailResponseSchema,
  mediaPreviewResponseSchema,
} from "@corporate-web/contracts";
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
  console.log(`[MEDIA_LIBRARY] PASS: ${label}`);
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
        await tracked.put(identity.storageKey, bytes, "image/png");
        assert.equal(await processImageAsset(identity.id, tracked), "ready");
      }
      return identity.id;
    }
    const ready = await fixture(`${tag}-a.png`, true);
    const pending = await fixture(`${tag}-b.png`, false);
    const app = createApp();
    const endpoint = "/api/v1/admin/media";
    const get = (suffix = "", header = admin) =>
      request(app)
        .get(endpoint + suffix)
        .set("Authorization", header);
    const patch = (id: string, body: object, header = admin) =>
      request(app).patch(`${endpoint}/${id}`).set("Authorization", header).send(body);
    assert.equal((await request(app).get(endpoint)).status, 401);
    for (const header of [editor, author]) {
      assert.equal((await get("", header)).status, 403);
      assert.equal((await get(`/${ready}/preview`, header)).status, 403);
      assert.equal((await patch(ready, { title: "denied" }, header)).status, 403);
    }
    check("Authentication and permissions");
    const first = await get().query({
      search: tag,
      limit: 1,
      page: 1,
      sortBy: "originalFilename",
      sortOrder: "asc",
    });
    assert.equal(first.status, 200);
    const page = mediaListResponseSchema.parse(first.body);
    assert.equal(page.data[0]?.id, ready);
    assert.equal(page.meta.pagination.total, 2);
    assert.equal(page.meta.pagination.hasNextPage, true);
    const second = mediaListResponseSchema.parse(
      (
        await get().query({
          search: tag,
          limit: 1,
          page: 2,
          sortBy: "originalFilename",
          sortOrder: "asc",
        })
      ).body,
    );
    assert.equal(second.data[0]?.id, pending);
    check("Search and stable pagination");
    const filtered = mediaListResponseSchema.parse(
      (await get().query({ search: tag, status: "READY", kind: "IMAGE" })).body,
    );
    assert.deepEqual(
      filtered.data.map((row) => row.id),
      [ready],
    );
    assert.equal((await get().query({ sortBy: "storageKey" })).status, 400);
    check("Filter and invalid query");
    const detail = await get(`/${ready}`);
    assert.equal(detail.status, 200);
    const record = mediaDetailResponseSchema.parse(detail.body).data;
    assert.equal(record.variants.length, 3);
    assert.equal(record.sizeBytes, bytes.length);
    assert.ok(!JSON.stringify(detail.body).includes("storageKey"));
    assert.ok(!JSON.stringify(detail.body).includes("processingToken"));
    assert.equal((await get(`/${randomUUID()}`)).status, 404);
    check("Safe detail serialization and not found");
    const updated = mediaDetailResponseSchema.parse(
      (await patch(ready, { title: "  Updated ", altText: " " })).body,
    ).data;
    assert.equal(updated.title, "Updated");
    assert.equal(updated.altText, null);
    assert.equal((await patch(ready, { status: "FAILED" })).status, 400);
    assert.equal((await patch(pending, { title: "no" })).status, 409);
    check("Metadata allowlist and state guard");
    assert.equal((await get(`/${pending}/preview`)).status, 409);
    assert.equal((await get(`/${ready}/preview`).query({ variant: "ORIGINAL" })).status, 400);
    check("Unready and original preview denied");
    const preview = await get(`/${ready}/preview`);
    assert.equal(preview.status, 200);
    assert.match(preview.headers["cache-control"] as string, /no-store/);
    const signed = mediaPreviewResponseSchema.parse(preview.body).data;
    assert.equal(signed.variant, "THUMBNAIL");
    const url = new URL(signed.url);
    assert.equal(url.searchParams.get("X-Amz-Expires"), "60");
    assert.ok(url.pathname.includes("/media/variants/"));
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15000) });
    assert.ok(response.ok);
    assert.equal(response.headers.get("content-type"), "image/webp");
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    const payload = Buffer.from(await response.arrayBuffer());
    assert.equal((await sharp(payload).metadata()).format, "webp");
    check("Real signed GET and cache policy");
    url.search = "";
    const unsigned = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15000) });
    assert.ok([401, 403, 404].includes(unsigned.status));
    await unsigned.body?.cancel();
    check("Unsigned storage access denied");
  } finally {
    try {
      for (const key of objects) await storage.delete(key);
      for (const fixture of fixtures) {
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
  console.log(`[MEDIA_LIBRARY] ${passed}/8 checks passed`);
}
void main().catch(() => {
  console.error("[MEDIA_LIBRARY] FAIL: check or cleanup failed");
  process.exitCode = 1;
});
