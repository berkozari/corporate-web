import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { pageDetailResponseSchema, pageMediaResponseSchema } from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";
import { createMediaIdentity } from "../src/modules/media/media-domain.js";
import { pageMediaKeys } from "../src/modules/pages/page-media.service.js";

let passed = 0;
function check(label: string): void {
  passed++;
  console.log(`[PAGE_MEDIA_HTTP] PASS: ${label}`);
}
async function main(): Promise<void> {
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
    ["localhost", "127.0.0.1", "[::1]"].includes(redis.hostname) && redis.port === "6382",
    "Local Redis required",
  );
  assert.ok(
    process.env.PAGE_SMOKE_CSRF_KEY && env.AUTH_CSRF_SECRET === process.env.PAGE_SMOKE_CSRF_KEY,
    "Run through the isolated HTTP smoke command",
  );
  const users: string[] = [];
  const assets: string[] = [];
  const pages: string[] = [];
  const prefix = `page-media-http-${randomUUID()}`;
  try {
    await connectDatabase();
    const passwordHash = await hashPassword(randomUUID());
    async function user(role: "ADMIN" | "EDITOR" | "AUTHOR") {
      const u = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          displayName: "Page media HTTP smoke",
          passwordHash,
          role,
        },
      });
      users.push(u.id);
      const token = generateRefreshToken();
      const session = await prisma.authSession.create({
        data: {
          userId: u.id,
          refreshTokenHash: token.tokenHash,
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
    const admin = await user("ADMIN");
    const editor = await user("EDITOR");
    const author = await user("AUTHOR");
    const app = createApp();
    const endpoint = "/api/v1/admin/pages";
    const created = await request(app)
      .post(endpoint)
      .set("Authorization", admin)
      .send({ title: prefix, slug: prefix, body: "HTTP media smoke" });
    assert.equal(created.status, 201);
    const page = pageDetailResponseSchema.parse(created.body).data;
    pages.push(page.id);

    await prisma.pageTranslation.create({
      data: {
        pageId: page.id,
        locale: "tr",
        title: "Türkçe test sayfası",
        slug: page.slug,
        body: "Türkçe test içeriği.",
      },
    });

    const path = `${endpoint}/${page.id}/media`;
    const get = (header = admin, url = path) => request(app).get(url).set("Authorization", header);
    const patch = (body: object, header = admin) =>
      request(app).patch(path).set("Authorization", header).send(body);
    const a = await asset(true);
    const b = await asset(true);
    const pending = await asset(false);
    assert.equal((await request(app).get(path)).status, 401);
    assert.equal((await request(app).patch(path).send({ coverMediaId: a })).status, 401);
    for (const actor of [editor, author]) {
      assert.equal((await get(actor)).status, 403);
      assert.equal((await patch({ coverMediaId: a }, actor)).status, 403);
    }
    check("Authentication and both route permissions");
    const empty = await get();
    assert.equal(empty.status, 200);
    assert.match(String(empty.headers["cache-control"]), /no-store/);
    assert.deepEqual(pageMediaResponseSchema.parse(empty.body).data, {
      coverMediaId: null,
      ogMediaId: null,
    });
    assert.equal((await get(admin, `${endpoint}/${randomUUID()}/media`)).status, 404);
    assert.equal((await get(admin, `${endpoint}/invalid/media`)).status, 400);
    for (const invalid of [{}, { coverMediaId: "invalid" }, { ogMediaId: a, status: "PUBLISHED" }])
      assert.equal((await patch(invalid)).status, 400);
    check("Strict validation, missing page and no-store");
    const attached = await patch({ coverMediaId: a, ogMediaId: a });
    assert.equal(attached.status, 200);
    assert.deepEqual(pageMediaResponseSchema.parse(attached.body).data, {
      coverMediaId: a,
      ogMediaId: a,
    });
    const denied = await request(app)
      .delete(`/api/v1/admin/media/${a}`)
      .set("Authorization", admin);
    assert.equal(denied.status, 409);
    check("Both slots and HTTP media deletion protection");
    assert.equal((await patch({ coverMediaId: b, ogMediaId: pending })).status, 409);
    assert.deepEqual(pageMediaResponseSchema.parse((await get()).body).data, {
      coverMediaId: a,
      ogMediaId: a,
    });
    const replaced = await patch({ coverMediaId: b });
    assert.equal(replaced.status, 200);
    assert.deepEqual(pageMediaResponseSchema.parse(replaced.body).data, {
      coverMediaId: b,
      ogMediaId: a,
    });
    const removed = await patch({ ogMediaId: null });
    assert.equal(removed.status, 200);
    assert.deepEqual(pageMediaResponseSchema.parse(removed.body).data, {
      coverMediaId: b,
      ogMediaId: null,
    });
    check("Atomic failure, partial replacement and removal");
    assert.equal(
      (await request(app).post(`${endpoint}/${page.id}/publish`).set("Authorization", admin))
        .status,
      200,
    );
    assert.equal((await patch({ coverMediaId: null })).status, 409);
    assert.equal(
      (await request(app).delete(`${endpoint}/${page.id}`).set("Authorization", admin)).status,
      409,
    );
    assert.equal(
      (await request(app).post(`${endpoint}/${page.id}/unpublish`).set("Authorization", admin))
        .status,
      200,
    );
    assert.equal(
      (await request(app).delete(`${endpoint}/${page.id}`).set("Authorization", admin)).status,
      204,
    );
    assert.equal(
      await prisma.mediaReference.count({
        where: { ownerKey: { in: Object.values(pageMediaKeys(page.id)) } },
      }),
      0,
    );
    assert.equal((await prisma.mediaAsset.findUniqueOrThrow({ where: { id: b } })).status, "READY");
    check("Publication protection and HTTP page deletion cleanup");
  } finally {
    try {
      // Include any fixture committed before a response assertion failed.
      const remaining = await prisma.page.findMany({
        where: { slug: prefix, createdById: { in: users } },
        select: { id: true },
      });
      const ids = [...new Set([...pages, ...remaining.map((p) => p.id)])];
      await prisma.mediaReference.deleteMany({
        where: {
          mediaAssetId: { in: assets },
          ownerKey: { in: ids.flatMap((id) => Object.values(pageMediaKeys(id))) },
        },
      });
      await prisma.page.deleteMany({ where: { id: { in: ids } } });
      await prisma.mediaAsset.deleteMany({ where: { id: { in: assets } } });
      await prisma.user.deleteMany({ where: { id: { in: users } } });
    } finally {
      await disconnectDatabase();
    }
  }
  assert.equal(passed, 5);
  console.log(`[PAGE_MEDIA_HTTP] ${passed}/5 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[PAGE_MEDIA_HTTP] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-media-http\.ts:\d+:\d+/)?.[0]
        : undefined,
    ...(error instanceof assert.AssertionError &&
    typeof error.actual === "number" &&
    typeof error.expected === "number"
      ? { actual: error.actual, expected: error.expected }
      : {}),
  });
  process.exitCode = 1;
});
