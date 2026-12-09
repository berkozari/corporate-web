import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { URL } from "node:url";
import request from "supertest";
import {
  pageTranslationResponseSchema,
  pageTranslationListResponseSchema,
} from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";

let passed = 0;

function check(label: string): void {
  passed++;
  console.log(`[PAGE_TRANSLATIONS] PASS: ${label}`);
}

async function main(): Promise<void> {
  const db = new URL(env.DATABASE_URL);
  const redis = new URL(env.REDIS_URL);
  const localHosts = ["localhost", "127.0.0.1", "[::1]"];

  assert.ok(
    env.NODE_ENV !== "production" &&
      localHosts.includes(db.hostname) &&
      db.port === "5435" &&
      ["/corporate_web", "/corporate_web_test"].includes(db.pathname) &&
      localHosts.includes(redis.hostname) &&
      redis.port === "6382",
    "Local database and Redis required",
  );

  const users: string[] = [];
  const pages: string[] = [];
  const prefix = `translation-smoke-${randomUUID()}`;

  try {
    await connectDatabase();

    const passwordHash = await hashPassword(randomUUID());

    async function user(role: "ADMIN" | "EDITOR" | "AUTHOR") {
      const actor = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          displayName: "Translation smoke",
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
    const author = await user("AUTHOR");

    async function makePage(slug: string) {
      const page = await prisma.page.create({
        data: {
          title: "Original English title",
          slug,
          body: "Original English body",
          createdById: admin.id,
        },
      });

      pages.push(page.id);
      return page;
    }

    const first = await makePage(prefix);
    const second = await makePage(`${prefix}-second`);

    const app = createApp();
    const base = "/api/v1/admin/pages";

    const endpoint = (id: string) => `${base}/${id}/translations`;

    const detail = `${endpoint(first.id)}/tr`;

    const payload = {
      title: "Hakkımızda",
      slug: prefix,
      body: "Türkçe içerik",
      seoTitle: "Türkçe başlık",
      seoDescription: null,
    };

    const get = (url: string, header = admin.header) =>
      request(app).get(url).set("Authorization", header);

    const post = (url: string, body: object) =>
      request(app).post(url).set("Authorization", admin.header).send(body);

    const put = (url: string, body: object) =>
      request(app).put(url).set("Authorization", admin.header).send(body);

    const remove = (url: string) => request(app).delete(url).set("Authorization", admin.header);

    assert.equal((await request(app).get(detail)).status, 401);

    assert.equal((await get(detail, editor.header)).status, 403);
    assert.equal((await get(detail, author.header)).status, 403);

    assert.equal(
      (await request(app).post(detail).set("Authorization", editor.header).send(payload)).status,
      403,
    );

    check("Authentication and permissions");

    for (const locale of ["en", "de", "TR"]) {
      assert.equal((await post(`${endpoint(first.id)}/${locale}`, payload)).status, 400);
    }

    assert.equal((await post(detail, { ...payload, slug: "admin" })).status, 400);

    assert.equal((await post(detail, { ...payload, status: "PUBLISHED" })).status, 400);

    check("Locale, reserved slug and payload validation");

    const empty = await get(endpoint(first.id));

    assert.equal(empty.status, 200);
    assert.deepEqual(pageTranslationListResponseSchema.parse(empty.body).data, []);

    assert.equal((await get(detail)).status, 404);
    assert.equal((await get(endpoint(randomUUID()))).status, 404);
    assert.equal((await put(detail, payload)).status, 404);
    assert.equal((await remove(detail)).status, 404);

    check("Empty lists and missing resources");

    const created = await post(detail, payload);

    assert.equal(created.status, 201);

    const translation = pageTranslationResponseSchema.parse(created.body).data;

    assert.equal(translation.pageId, first.id);
    assert.equal(translation.locale, "tr");
    assert.equal(translation.slug, prefix);

    check("Create translation with independent slug namespace");

    const listed = await get(endpoint(first.id));

    assert.equal(listed.status, 200);
    assert.match(String(listed.headers["cache-control"]), /no-store/);

    assert.equal(pageTranslationListResponseSchema.parse(listed.body).data.length, 1);

    const found = await get(detail);

    assert.equal(found.status, 200);
    assert.deepEqual(pageTranslationResponseSchema.parse(found.body).data, translation);

    check("Translation list, detail and cache policy");

    assert.equal((await post(detail, payload)).status, 409);

    check("Duplicate translation rejected");

    assert.equal((await post(`${endpoint(second.id)}/tr`, payload)).status, 409);

    check("Localized slug conflict rejected");

    const replaced = await put(detail, {
      ...payload,
      title: "Güncellenmiş başlık",
      seoTitle: null,
    });

    assert.equal(replaced.status, 200);

    const updated = pageTranslationResponseSchema.parse(replaced.body).data;

    assert.equal(updated.title, "Güncellenmiş başlık");
    assert.equal(updated.seoTitle, null);
    assert.equal(updated.createdAt, translation.createdAt);

    check("Complete replacement and nullable SEO fields");

    const parent = await prisma.page.findUniqueOrThrow({
      where: { id: first.id },
    });

    assert.equal(parent.title, first.title);
    assert.equal(parent.slug, first.slug);
    assert.equal(parent.body, first.body);
    assert.equal(parent.updatedById, admin.id);

    check("Default content preserved and provenance updated");

    await prisma.page.update({
      where: { id: first.id },
      data: {
        status: "PUBLISHED",
        publishedAt: new Date(),
      },
    });

    assert.equal((await get(detail)).status, 200);
    assert.equal((await post(detail, payload)).status, 409);
    assert.equal((await put(detail, payload)).status, 409);
    assert.equal((await remove(detail)).status, 409);

    await prisma.page.update({
      where: { id: first.id },
      data: {
        status: "DRAFT",
        publishedAt: null,
      },
    });

    check("Published-page mutation protection");

    assert.equal((await remove(detail)).status, 204);
    assert.equal((await get(detail)).status, 404);

    assert.deepEqual(
      pageTranslationListResponseSchema.parse((await get(endpoint(first.id))).body).data,
      [],
    );

    check("Translation deletion without deleting parent");

    assert.equal((await post(detail, payload)).status, 201);

    await prisma.page.delete({
      where: { id: first.id },
    });

    assert.equal(
      await prisma.pageTranslation.count({
        where: { pageId: first.id },
      }),
      0,
    );

    assert.ok(
      await prisma.page.findUnique({
        where: { id: second.id },
      }),
    );

    check("Parent cascade and page isolation");
  } finally {
    try {
      await prisma.page.deleteMany({
        where: { id: { in: pages } },
      });

      await prisma.user.deleteMany({
        where: { id: { in: users } },
      });
    } finally {
      await disconnectDatabase();
    }
  }

  assert.equal(passed, 12);

  console.log(`[PAGE_TRANSLATIONS] ${passed}/12 checks passed`);
}

void main().catch((error: unknown) => {
  console.error("[PAGE_TRANSLATIONS] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-translations\.ts:\d+:\d+/)?.[0]
        : undefined,
  });

  process.exitCode = 1;
});
