import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { URL } from "node:url";
import request from "supertest";
import { createDefaultPageBlock, publicPageResponseSchema } from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";

let passed = 0;

function check(label: string) {
  passed++;
  console.log(`[PUBLIC_PAGES] PASS: ${label}`);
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

  const ids: string[] = [];
  const prefix = `public-smoke-${randomUUID()}`;
  const enSlug = `${prefix}-en`;
  const trSlug = `${prefix}-tr`;

  try {
    await connectDatabase();

    const page = await prisma.page.create({
      data: {
        title: "Original English title",
        slug: enSlug,
        body: "Original English body",
      },
    });

    ids.push(page.id);

    await prisma.pageTranslation.create({
      data: {
        pageId: page.id,
        locale: "tr",
        title: "Türkçe sayfa başlığı",
        slug: trSlug,
        body: "Türkçe sayfa içeriği",
      },
    });

    const original = createDefaultPageBlock("SPACER");

    const block = await prisma.pageBlock.create({
      data: {
        pageId: page.id,
        position: 0,
        type: original.type,
        schemaVersion: original.schemaVersion,
        data: original.data,
      },
    });

    const app = createApp();

    const get = (locale: string, slug: string) =>
      request(app).get(`/api/v1/public/pages/${locale}/${slug}`);

    assert.equal((await get("en", enSlug)).status, 404);
    assert.equal((await get("tr", trSlug)).status, 404);

    check("Draft pages are not public");

    await prisma.page.update({
      where: { id: page.id },
      data: {
        status: "PUBLISHED",
        publishedAt: new Date(),
      },
    });

    const first = await get("en", enSlug);

    assert.equal(first.status, 200);
    assert.match(String(first.headers["cache-control"]), /no-store/);

    const en = publicPageResponseSchema.parse(first.body).data;

    assert.equal(en.locale, "en");
    assert.equal(en.title, page.title);
    assert.equal(en.blocks.length, 1);
    assert.equal(en.alternates.en, enSlug);
    assert.equal(en.alternates.tr, null);

    check("Anonymous English access and unavailable alternate");

    assert.equal((await get("tr", trSlug)).status, 404);

    check("Missing enabled translation is not exposed");

    await prisma.pageBlockTranslation.create({
      data: {
        blockId: block.id,
        locale: "tr",
        schemaVersion: 1,
        data: { size: "XL" },
      },
    });

    const localized = await get("tr", trSlug);

    assert.equal(localized.status, 200);

    const tr = publicPageResponseSchema.parse(localized.body).data;

    assert.equal(tr.locale, "tr");
    assert.equal(tr.title, "Türkçe sayfa başlığı");
    assert.equal(tr.body, "Türkçe sayfa içeriği");

    assert.deepEqual(tr.blocks, [
      {
        type: "SPACER",
        schemaVersion: 1,
        data: { size: "XL" },
      },
    ]);

    check("Exact localized content and blocks");

    assert.deepEqual(tr.alternates, {
      en: enSlug,
      tr: trSlug,
    });

    assert.deepEqual(
      publicPageResponseSchema.parse((await get("en", enSlug)).body).data.alternates,
      tr.alternates,
    );

    check("Reciprocal localized alternates");

    assert.equal((await get("en", trSlug)).status, 404);
    assert.equal((await get("tr", enSlug)).status, 404);
    assert.equal((await get("de", enSlug)).status, 404);
    assert.equal((await get("en", "admin")).status, 404);

    check("Locale and reserved slug isolation");

    await prisma.pageBlock.create({
      data: {
        pageId: page.id,
        position: 1,
        type: "HERO",
        schemaVersion: 1,
        data: createDefaultPageBlock("HERO").data,
        isEnabled: false,
      },
    });

    const afterDisabled = await get("tr", trSlug);

    assert.equal(afterDisabled.status, 200);

    assert.equal(publicPageResponseSchema.parse(afterDisabled.body).data.blocks.length, 1);

    check("Disabled blocks do not affect locale availability");

    // The strict response contract rejects private extra fields.
    assert.ok(publicPageResponseSchema.safeParse(localized.body).success);

    assert.equal(Object.hasOwn(tr, "createdById"), false);
    assert.equal(Object.hasOwn(tr, "updatedById"), false);

    check("Public DTO does not expose editorial provenance");

    await prisma.page.update({
      where: { id: page.id },
      data: {
        status: "DRAFT",
        publishedAt: null,
      },
    });

    assert.equal((await get("en", enSlug)).status, 404);
    assert.equal((await get("tr", trSlug)).status, 404);

    check("Unpublish removes public access");

    const renamedSlug = `${prefix}-renamed`;

    await prisma.pageTranslation.update({
      where: {
        pageId_locale: {
          pageId: page.id,
          locale: "tr",
        },
      },
      data: { slug: renamedSlug },
    });

    await prisma.page.update({
      where: { id: page.id },
      data: {
        status: "PUBLISHED",
        publishedAt: new Date(),
      },
    });

    assert.equal((await get("tr", trSlug)).status, 404);
    assert.equal((await get("tr", renamedSlug)).status, 200);

    check("Localized slug changes take effect");

    await prisma.pageTranslation.delete({
      where: {
        pageId_locale: {
          pageId: page.id,
          locale: "tr",
        },
      },
    });

    const remaining = await get("en", enSlug);

    assert.equal(remaining.status, 200);

    assert.equal(publicPageResponseSchema.parse(remaining.body).data.alternates.tr, null);

    assert.equal((await get("tr", renamedSlug)).status, 404);

    check("Missing page translation removes alternate");
  } finally {
    try {
      await prisma.page.deleteMany({
        where: { id: { in: ids } },
      });
    } finally {
      await disconnectDatabase();
    }
  }

  assert.equal(passed, 11);
  console.log(`[PUBLIC_PAGES] ${passed}/11 checks passed`);
}

void main().catch((error: unknown) => {
  console.error("[PUBLIC_PAGES] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-public-pages\.ts:\d+:\d+/)?.[0]
        : undefined,
  });

  process.exitCode = 1;
});
