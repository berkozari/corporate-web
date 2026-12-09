import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { URL } from "node:url";
import request from "supertest";
import {
  createDefaultPageBlock,
  pageBlockResponseSchema,
  blockTranslationResponseSchema,
  blockTranslationListResponseSchema,
} from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { hashPassword } from "../src/lib/password.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { createMediaIdentity } from "../src/modules/media/media-domain.js";
import {
  blockMediaOwnerKey,
  translatedBlockMediaOwnerKey,
} from "../src/modules/page-builder/block-media.js";

let passed = 0;

function check(label: string) {
  passed++;
  console.log(`[BLOCK_TRANSLATIONS] PASS: ${label}`);
}

async function main() {
  const db = new URL(env.DATABASE_URL);
  const redis = new URL(env.REDIS_URL);
  const hosts = ["localhost", "127.0.0.1", "[::1]"];

  assert.ok(
    env.NODE_ENV !== "production" &&
      hosts.includes(db.hostname) &&
      db.port === "5435" &&
      ["/corporate_web", "/corporate_web_test"].includes(db.pathname) &&
      hosts.includes(redis.hostname) &&
      redis.port === "6382",
    "Local database and Redis required",
  );

  const pages: string[] = [];
  const assets: string[] = [];
  const users: string[] = [];

  try {
    await connectDatabase();

    const user = await prisma.user.create({
      data: {
        email: `${randomUUID()}@example.invalid`,
        displayName: "Block translation smoke",
        passwordHash: await hashPassword(randomUUID()),
        role: "ADMIN",
      },
    });

    users.push(user.id);

    const token = generateRefreshToken();

    const session = await prisma.authSession.create({
      data: {
        userId: user.id,
        refreshTokenHash: token.tokenHash,
        expiresAt: new Date(Date.now() + 600000),
      },
    });

    const access = await signAccessToken({
      userId: user.id,
      sessionId: session.id,
      sessionExpiresAt: session.expiresAt,
    });

    const header = `Bearer ${access.token}`;

    async function makePage() {
      const page = await prisma.page.create({
        data: {
          title: "Block translation smoke",
          slug: `block-translation-${randomUUID()}`,
          body: "Original content",
          createdById: user.id,
        },
      });

      pages.push(page.id);

      return page.id;
    }

    async function asset(ready: boolean) {
      const identity = createMediaIdentity();

      await prisma.mediaAsset.create({
        data: {
          ...identity,
          originalFilename: "fixture.png",
          kind: "IMAGE",
          expectedMimeType: "image/png",
          expectedSizeBytes: 8n,
          uploadExpiresAt: new Date(Date.now() + 600000),
          ...(ready
            ? {
                status: "READY",
                mimeType: "image/png",
                sizeBytes: 8n,
                checksumSha256: "a".repeat(64),
                width: 1,
                height: 1,
              }
            : {}),
        },
      });

      assets.push(identity.id);

      return identity.id;
    }

    const pageId = await makePage();
    const otherPageId = await makePage();

    const originalAsset = await asset(true);
    const translatedAsset = await asset(true);
    const pendingAsset = await asset(false);

    const app = createApp();

    const base = `/api/v1/admin/pages/${pageId}`;
    const listPath = `${base}/block-translations`;

    const get = (path: string) => request(app).get(path).set("Authorization", header);

    const post = (path: string, data: object) =>
      request(app).post(path).set("Authorization", header).send(data);

    const put = (path: string, data: object) =>
      request(app).put(path).set("Authorization", header).send(data);

    const remove = (path: string) => request(app).delete(path).set("Authorization", header);

    const image = (mediaId: string, altText: string) => ({
      type: "IMAGE",
      schemaVersion: 1,
      data: {
        mediaId,
        altText,
        caption: "",
      },
    });

    const original = image(originalAsset, "Original image");
    const translated = image(translatedAsset, "Türkçe görsel");

    const created = await post(`${base}/blocks`, original);

    assert.equal(created.status, 201);

    const block = pageBlockResponseSchema.parse(created.body).data;

    const path = `${base}/blocks/${block.id}/translations/tr`;

    const originalKey = blockMediaOwnerKey(pageId, block.id);
    const translatedKey = translatedBlockMediaOwnerKey(pageId, block.id, "tr");

    async function refs(ownerKey: string) {
      return (
        await prisma.mediaReference.findMany({
          where: { ownerKey },
          select: { mediaAssetId: true },
          orderBy: { mediaAssetId: "asc" },
        })
      ).map((row) => row.mediaAssetId);
    }

    assert.equal((await request(app).get(listPath)).status, 401);

    assert.equal((await post(path.replace(/\/tr$/, "/en"), translated)).status, 400);

    assert.equal((await post(path.replace(/\/tr$/, "/de"), translated)).status, 400);

    check("Authentication and locale validation");

    assert.equal((await get(path)).status, 404);
    assert.equal((await put(path, translated)).status, 404);
    assert.equal((await remove(path)).status, 404);

    assert.deepEqual(blockTranslationListResponseSchema.parse((await get(listPath)).body).data, []);

    check("Missing translation and empty list");

    assert.equal((await post(path, createDefaultPageBlock("SPACER"))).status, 409);

    assert.equal((await post(path.replace(pageId, otherPageId), translated)).status, 404);

    check("Parent ownership and block type validation");

    const result = await post(path, translated);

    assert.equal(result.status, 201);

    const row = blockTranslationResponseSchema.parse(result.body).data;

    assert.equal(row.blockId, block.id);
    assert.equal(row.locale, "tr");
    assert.deepEqual(row.content, translated);

    check("Create translated block");

    assert.equal((await post(path, translated)).status, 409);

    assert.deepEqual(
      blockTranslationResponseSchema.parse((await get(path)).body).data.content,
      translated,
    );

    assert.equal(
      blockTranslationListResponseSchema.parse((await get(listPath)).body).data.length,
      1,
    );

    check("Duplicate protection and read operations");

    assert.deepEqual(await refs(originalKey), [originalAsset]);
    assert.deepEqual(await refs(translatedKey), [translatedAsset]);

    check("Locale-specific media references");

    assert.equal((await put(path, image(pendingAsset, "Invalid"))).status, 409);

    assert.deepEqual(await refs(translatedKey), [translatedAsset]);

    assert.deepEqual(
      blockTranslationResponseSchema.parse((await get(path)).body).data.content,
      translated,
    );

    check("Invalid media mutation rolls back");

    assert.equal((await put(path, image(originalAsset, "Yeni açıklama"))).status, 200);

    assert.deepEqual(await refs(originalKey), [originalAsset]);
    assert.deepEqual(await refs(translatedKey), [originalAsset]);

    const parentBlock = await prisma.pageBlock.findUniqueOrThrow({
      where: { id: block.id },
    });

    assert.deepEqual(parentBlock.data, original.data);

    check("Replacement preserves default content");

    await prisma.page.update({
      where: { id: pageId },
      data: {
        status: "PUBLISHED",
        publishedAt: new Date(),
      },
    });

    assert.equal((await get(path)).status, 200);
    assert.equal((await put(path, translated)).status, 409);
    assert.equal((await remove(path)).status, 409);
    assert.equal((await post(path, translated)).status, 409);

    await prisma.page.update({
      where: { id: pageId },
      data: {
        status: "DRAFT",
        publishedAt: null,
      },
    });

    check("Published page remains read-only");

    assert.equal((await remove(path)).status, 204);

    assert.deepEqual(await refs(translatedKey), []);
    assert.deepEqual(await refs(originalKey), [originalAsset]);

    assert.equal(
      await prisma.pageBlock.count({
        where: { id: block.id },
      }),
      1,
    );

    check("Translation deletion preserves original references");

    assert.equal((await post(path, translated)).status, 201);
    assert.equal((await remove(`${base}/blocks/${block.id}`)).status, 204);

    assert.equal(
      await prisma.pageBlockTranslation.count({
        where: { blockId: block.id },
      }),
      0,
    );

    assert.deepEqual(await refs(originalKey), []);
    assert.deepEqual(await refs(translatedKey), []);

    check("Parent block cascade and media cleanup");

    const spacer = await post(`${base}/blocks`, createDefaultPageBlock("SPACER"));

    assert.equal(spacer.status, 201);

    const spacerId = pageBlockResponseSchema.parse(spacer.body).data.id;

    const spacerPath = `${base}/blocks/${spacerId}/translations/tr`;

    assert.equal((await post(spacerPath, createDefaultPageBlock("SPACER"))).status, 201);

    const newImage = await post(`${base}/blocks`, original);
    assert.equal(newImage.status, 201);

    const newImageId = pageBlockResponseSchema.parse(newImage.body).data.id;

    assert.equal(
      (await post(`${base}/blocks/${newImageId}/translations/tr`, translated)).status,
      201,
    );

    assert.equal((await remove(base)).status, 204);

    assert.equal(
      await prisma.pageBlockTranslation.count({
        where: { blockId: { in: [spacerId, newImageId] } },
      }),
      0,
    );

    assert.equal(
      await prisma.mediaReference.count({
        where: {
          ownerKey: { startsWith: `page:${pageId}:` },
        },
      }),
      0,
    );

    check("Parent page cascade and localized reference cleanup");
  } finally {
    try {
      if (pages.length) {
        await prisma.mediaReference.deleteMany({
          where: {
            OR: pages.map((id) => ({
              ownerKey: { startsWith: `page:${id}:` },
            })),
          },
        });
      }

      await prisma.page.deleteMany({
        where: { id: { in: pages } },
      });

      await prisma.mediaAsset.deleteMany({
        where: { id: { in: assets } },
      });

      await prisma.user.deleteMany({
        where: { id: { in: users } },
      });
    } finally {
      await disconnectDatabase();
    }
  }

  assert.equal(passed, 12);

  console.log(`[BLOCK_TRANSLATIONS] ${passed}/12 checks passed`);
}

void main().catch((error: unknown) => {
  console.error("[BLOCK_TRANSLATIONS] FAIL", {
    completedChecks: passed,
    ...(error instanceof assert.AssertionError
      ? {
          actual: error.actual,
          expected: error.expected,
        }
      : {}),

    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-block-translations\.ts:\d+:\d+/)?.[0]
        : undefined,
  });

  process.exitCode = 1;
});
