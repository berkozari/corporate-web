import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { URL } from "node:url";
import request from "supertest";
import {
  pageBlockResponseSchema,
  publicationReadinessResponseSchema,
} from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { hashPassword } from "../src/lib/password.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { createMediaIdentity } from "../src/modules/media/media-domain.js";
import { translatedBlockMediaOwnerKey } from "../src/modules/page-builder/block-media.js";

let passed = 0;

function check(label: string) {
  passed++;
  console.log(`[LOCALIZATION_READINESS] PASS: ${label}`);
}

async function main() {
  const db = new URL(env.DATABASE_URL);
  const redis = new URL(env.REDIS_URL);
  const local = (url: URL) => ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);

  assert.ok(
    env.NODE_ENV !== "production" &&
      local(db) &&
      db.port === "5435" &&
      ["/corporate_web", "/corporate_web_test"].includes(db.pathname) &&
      local(redis) &&
      redis.port === "6382",
    "Local database and Redis required",
  );

  assert.ok(
    process.env.PAGE_SMOKE_CSRF_KEY && env.AUTH_CSRF_SECRET === process.env.PAGE_SMOKE_CSRF_KEY,
    "Run through the isolated HTTP smoke command",
  );

  const pages: string[] = [];
  const assets: string[] = [];
  const users: string[] = [];

  try {
    await connectDatabase();

    const passwordHash = await hashPassword(randomUUID());

    async function user(role: "ADMIN" | "EDITOR") {
      const actor = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          displayName: "Localization readiness smoke",
          passwordHash,
          role,
        },
      });

      users.push(actor.id);

      const token = generateRefreshToken();

      const session = await prisma.authSession.create({
        data: {
          userId: actor.id,
          refreshTokenHash: token.tokenHash,
          expiresAt: new Date(Date.now() + 600000),
        },
      });

      const access = await signAccessToken({
        userId: actor.id,
        sessionId: session.id,
        sessionExpiresAt: session.expiresAt,
      });

      return {
        id: actor.id,
        header: `Bearer ${access.token}`,
      };
    }

    const admin = await user("ADMIN");
    const editor = await user("EDITOR");

    const prefix = `readiness-smoke-${randomUUID()}`;

    const page = await prisma.page.create({
      data: {
        title: "Original page",
        slug: `${prefix}-en`,
        body: "English content",
        createdById: admin.id,
      },
    });

    pages.push(page.id);

    const app = createApp();
    const base = `/api/v1/admin/pages/${page.id}`;
    const endpoint = `${base}/publication-readiness`;

    const get = (path: string) => request(app).get(path).set("Authorization", admin.header);

    const post = (path: string, body: object = {}) =>
      request(app).post(path).set("Authorization", admin.header).send(body);

    const put = (path: string, body: object) =>
      request(app).put(path).set("Authorization", admin.header).send(body);

    const remove = (path: string) => request(app).delete(path).set("Authorization", admin.header);

    const publish = () => post(`${base}/publish`);

    async function report() {
      const response = await get(endpoint);

      assert.equal(response.status, 200);
      assert.match(String(response.headers["cache-control"]), /no-store/);

      return publicationReadinessResponseSchema.parse(response.body).data;
    }

    async function assertDraft() {
      const saved = await prisma.page.findUniqueOrThrow({
        where: { id: page.id },
      });

      assert.equal(saved.status, "DRAFT");
      assert.equal(saved.publishedAt, null);
    }

    assert.equal((await request(app).get(endpoint)).status, 401);

    assert.equal(
      (await request(app).get(endpoint).set("Authorization", editor.header)).status,
      403,
    );

    assert.equal(
      (await get(`/api/v1/admin/pages/${randomUUID()}/publication-readiness`)).status,
      404,
    );

    check("Readiness authentication, permissions and missing pages");

    const initial = await report();

    assert.equal(initial.locales.en.ready, true);
    assert.equal(initial.locales.tr.page, "MISSING");
    assert.equal(initial.canPublish, false);
    assert.equal((await publish()).status, 409);

    await assertDraft();

    check("Missing page translation blocks publication");

    const translation = {
      title: "Türkçe sayfa",
      slug: `${prefix}-tr`,
      body: "Türkçe içerik",
      seoTitle: null,
      seoDescription: null,
    };

    assert.equal((await post(`${base}/translations/tr`, translation)).status, 201);

    function hero(title: string, mediaId: string | null = null) {
      return {
        type: "HERO",
        schemaVersion: 1,
        data: {
          title,
          description: "",
          mediaId,
          button: null,
        },
      };
    }

    const created = await post(`${base}/blocks`, hero("Original hero"));

    assert.equal(created.status, 201);

    const block = pageBlockResponseSchema.parse(created.body).data;

    const blockPath = `${base}/blocks/${block.id}/translations/tr`;

    const missing = await report();

    assert.equal(missing.locales.tr.page, "READY");
    assert.equal(missing.locales.tr.blocks[0]?.state, "MISSING");
    assert.equal(missing.locales.tr.completed, 1);
    assert.equal(missing.locales.tr.total, 2);
    assert.equal((await publish()).status, 409);

    await assertDraft();

    check("Missing enabled block translation blocks publication");

    assert.equal((await post(blockPath, hero(""))).status, 201);

    assert.equal((await report()).locales.tr.blocks[0]?.state, "INCOMPLETE");

    assert.equal((await publish()).status, 409);

    await assertDraft();

    check("Incomplete translated block blocks publication");

    const identity = createMediaIdentity();

    await prisma.mediaAsset.create({
      data: {
        ...identity,
        originalFilename: "readiness.png",
        kind: "IMAGE",
        status: "READY",
        expectedMimeType: "image/png",
        expectedSizeBytes: 8n,
        mimeType: "image/png",
        sizeBytes: 8n,
        checksumSha256: "a".repeat(64),
        width: 1,
        height: 1,
        uploadExpiresAt: new Date(Date.now() + 600000),
      },
    });

    assets.push(identity.id);

    const translatedHero = hero("Türkçe hero", identity.id);

    assert.equal((await put(blockPath, translatedHero)).status, 200);

    const ownerKey = translatedBlockMediaOwnerKey(page.id, block.id, "tr");

    // Simulate inconsistent historical data in this test fixture only.
    await prisma.mediaReference.deleteMany({
      where: { ownerKey },
    });

    assert.equal((await report()).locales.tr.blocks[0]?.state, "MEDIA_INVALID");

    assert.equal((await publish()).status, 409);

    await assertDraft();

    check("Invalid localized media references block publication");

    // The normal replacement API restores the missing reference.
    assert.equal((await put(blockPath, translatedHero)).status, 200);

    const disabled = await post(`${base}/blocks`, hero(""));

    assert.equal(disabled.status, 201);

    const disabledId = pageBlockResponseSchema.parse(disabled.body).data.id;

    assert.equal(
      (
        await request(app)
          .patch(`${base}/blocks/${disabledId}`)
          .set("Authorization", admin.header)
          .send({ isEnabled: false })
      ).status,
      200,
    );

    const ready = await report();

    assert.equal(ready.canPublish, true);
    assert.equal(ready.locales.en.completed, 2);
    assert.equal(ready.locales.tr.completed, 2);
    assert.equal(ready.locales.tr.total, 2);

    check("Repaired references and disabled block exclusion");

    assert.equal((await publish()).status, 200);

    const published = await report();

    assert.equal(published.status, "PUBLISHED");
    assert.equal(published.locales.en.ready, true);
    assert.equal(published.locales.tr.ready, true);
    assert.equal(published.canPublish, false);

    assert.equal((await request(app).get(`/api/v1/public/pages/en/${page.slug}`)).status, 200);

    assert.equal(
      (await request(app).get(`/api/v1/public/pages/tr/${translation.slug}`)).status,
      200,
    );

    check("Complete localized page publishes and becomes public");

    // Simulate a legacy published record with a missing translation.
    await prisma.pageTranslation.delete({
      where: {
        pageId_locale: {
          pageId: page.id,
          locale: "tr",
        },
      },
    });

    assert.equal(
      (await request(app).get(`/api/v1/public/pages/tr/${translation.slug}`)).status,
      404,
    );

    assert.equal((await post(`${base}/unpublish`)).status, 200);

    assert.equal((await publish()).status, 409);

    await assertDraft();

    check("Legacy unpublish remains available; incomplete republish rejected");

    assert.equal((await post(`${base}/translations/tr`, translation)).status, 201);

    assert.equal((await report()).canPublish, true);

    // A readiness report must not authorize a later stale publish.
    const [publication, deletion] = await Promise.all([
      publish(),
      remove(`${base}/translations/tr`),
    ]);

    const publicationWon = publication.status === 200 && deletion.status === 409;

    const deletionWon = publication.status === 409 && deletion.status === 204;

    assert.ok(publicationWon || deletionWon);

    const finalPage = await prisma.page.findUniqueOrThrow({
      where: { id: page.id },
    });

    const remaining = await prisma.pageTranslation.count({
      where: { pageId: page.id, locale: "tr" },
    });

    assert.equal(finalPage.status, publicationWon ? "PUBLISHED" : "DRAFT");

    assert.equal(remaining, publicationWon ? 1 : 0);

    check("Concurrent publication and translation deletion preserve readiness");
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

  assert.equal(passed, 9);

  console.log(`[LOCALIZATION_READINESS] ${passed}/9 checks passed`);
}

void main().catch((error: unknown) => {
  console.error("[LOCALIZATION_READINESS] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-localization-readiness\.ts:\d+:\d+/)?.[0]
        : undefined,
  });

  process.exitCode = 1;
});
