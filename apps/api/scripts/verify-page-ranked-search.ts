import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { rankedContentSearchResponseSchema } from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { BlogPublicationService } from "../src/modules/blog/blog-publication.service.js";
const marker = `ranked${randomUUID()
  .replaceAll("-", "")
  .replace(/\d/g, (digit) => String.fromCharCode(103 + Number(digit)))}`;
const actor = randomUUID();
const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
let passed = 0;
const check = (label: string) => console.log(`[RANKED_SEARCH] PASS ${++passed}: ${label}`);
async function main() {
  const db = new URL(env.DATABASE_URL),
    redis = new URL(env.REDIS_URL);
  assert.ok(
    env.NODE_ENV !== "production" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(db.hostname) &&
      db.port === "5435" &&
      ["/corporate_web", "/corporate_web_test"].includes(db.pathname),
  );
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(redis.hostname) && redis.port === "6382");
  assert.ok(
    process.env.PAGE_SMOKE_CSRF_KEY && env.AUTH_CSRF_SECRET === process.env.PAGE_SMOKE_CSRF_KEY,
  );
  let authorId: string | undefined,
    postId: string | undefined,
    categoryId: string | undefined,
    tagId: string | undefined;
  const pageIds: string[] = [];
  try {
    await connectDatabase();
    const app = createApp();
    const publication = new BlogPublicationService(prisma);
    let requests = 0;
    const get = (params: Record<string, string | number>) => {
      requests++;
      return request(app)
        .get("/api/v1/public/search")
        .query({ locale: "en", query: marker, ...params });
    };
    async function search(params: Record<string, string | number> = {}) {
      const result = await get(params);
      assert.equal(result.status, 200);
      assert.equal(result.headers["cache-control"], "no-store");
      return rankedContentSearchResponseSchema.parse(result.body).data;
    }
    assert.equal((await get({ locale: "de" })).status, 400);
    assert.equal((await get({ page: 21 })).status, 400);
    assert.equal((await get({ kind: "PAGE", tagId: randomUUID() })).status, 400);
    assert.equal((await get({ unknown: "field" })).status, 400);
    assert.deepEqual((await search({ query: "the and" })).items, []);
    check("Public contract, no-store and stopword behavior");
    const fixtures = Array.from({ length: 55 }, (_, index) => ({
      id: randomUUID(),
      title: marker,
      slug: `${marker}-${index}`,
      body: "Page body",
      status: "PUBLISHED" as const,
      publishedAt: new Date(),
    }));
    pageIds.push(...fixtures.map((row) => row.id));
    await prisma.page.createMany({ data: fixtures });
    const low = await prisma.page.create({
      data: {
        title: "Body match",
        slug: `${marker}-body`,
        body: marker,
        status: "PUBLISHED",
        publishedAt: new Date(),
      },
    });
    pageIds.push(low.id);
    const first = await search({ kind: "PAGE", page: 1, limit: 20 });
    const second = await search({ kind: "PAGE", page: 2, limit: 20 });
    const third = await search({ kind: "PAGE", page: 3, limit: 20 });
    assert.equal(first.hasNext, true);
    assert.equal(second.hasNext, true);
    assert.equal(third.hasNext, false);
    assert.deepEqual(
      [...first.items, ...second.items, ...third.items].map((item) => item.id),
      [...fixtures.map((item) => item.id).sort(), low.id],
    );
    assert.ok(first.items[0]!.score > third.items[third.items.length - 1]!.score);
    assert.deepEqual(await search({ kind: "PAGE", page: 2, limit: 20 }), second);
    check("Relevance, stable ties and deterministic pages beyond 50 candidates");
    const category = await prisma.blogCategory.create({ data: { name: "Category", slug: marker } });
    categoryId = category.id;
    await prisma.blogCategoryTranslation.create({
      data: { categoryId, locale: "tr", name: "Kategori", slug: marker },
    });
    const tag = await prisma.blogTag.create({ data: { name: "Tag", slug: marker } });
    tagId = tag.id;
    await prisma.blogTagTranslation.create({
      data: { tagId, locale: "tr", name: "Etiket", slug: marker },
    });
    const author = await prisma.blogAuthor.create({
      data: { displayName: "Search writer", slug: marker },
    });
    authorId = author.id;
    const post = await prisma.blogPost.create({
      data: { authorId, title: marker, slug: marker, body: doc("English body") },
    });
    postId = post.id;
    await prisma.blogPostTranslation.create({
      data: {
        postId,
        locale: "tr",
        title: `${marker}turkish`,
        slug: `${marker}-tr`,
        body: doc("Türkçe içerik"),
      },
    });
    await prisma.blogPostCategory.create({ data: { postId, categoryId } });
    await prisma.blogPostTag.create({ data: { postId, tagId } });
    assert.deepEqual((await search({ kind: "BLOG" })).items, []);
    const ready = await publication.get(postId);
    assert.deepEqual(ready.blockers, []);
    const review = await publication.command(postId, actor, {
      action: "submit",
      expectedSourceHash: ready.sourceHash,
    });
    assert.ok(review.working);
    assert.deepEqual((await search({ kind: "BLOG" })).items, []);
    const approved = await publication.command(postId, actor, {
      action: "approve",
      revisionId: review.working.id,
      expectedVersion: review.working.version,
    });
    assert.ok(approved.working);
    const live = await publication.command(postId, actor, {
      action: "publish",
      revisionId: approved.working.id,
      expectedVersion: approved.working.version,
    });
    assert.ok(live.live);
    const matches = await search({ categoryId, tagId });
    assert.deepEqual(
      matches.items.map((item) => item.id),
      [postId],
    );
    assert.equal(matches.items[0]?.snippet, marker);
    assert.deepEqual((await search({ categoryId, tagId: randomUUID() })).items, []);
    assert.deepEqual(
      (await search({ locale: "tr", query: `${marker}turkish`, kind: "BLOG" })).items.map(
        (item) => item.id,
      ),
      [postId],
    );
    assert.deepEqual(
      (await search({ locale: "en", query: `${marker}turkish`, kind: "BLOG" })).items,
      [],
    );
    check("Bilingual published blog, AND taxonomy filters and snippets");
    await prisma.blogPostCategory.deleteMany({ where: { postId } });
    await prisma.blogPostTag.deleteMany({ where: { postId } });
    await prisma.blogPost.update({ where: { id: postId }, data: { title: `${marker}edited` } });
    assert.deepEqual(
      (await search({ categoryId, tagId })).items.map((item) => item.id),
      [postId],
    );
    assert.deepEqual((await search({ query: `${marker}edited`, kind: "BLOG" })).items, []);
    await publication.command(postId, actor, {
      action: "unpublish",
      revisionId: live.live.id,
      expectedVersion: live.live.version,
    });
    assert.deepEqual((await search({ kind: "BLOG" })).items, []);
    check("Draft relationship isolation and unpublish");
    // A high-ranked SQL candidate is not sufficient: invalid localized blocks prevent public rendering.
    const invalid = await prisma.page.create({
      data: {
        title: "Invalid locale",
        slug: `${marker}-invalid`,
        status: "PUBLISHED",
        publishedAt: new Date(),
      },
    });
    pageIds.push(invalid.id);
    await prisma.pageTranslation.create({
      data: {
        pageId: invalid.id,
        locale: "tr",
        title: marker,
        slug: `${marker}-invalid-tr`,
        body: marker,
      },
    });
    await prisma.pageBlock.create({
      data: {
        pageId: invalid.id,
        type: "RICH_TEXT",
        position: 0,
        schemaVersion: 1,
        data: { sections: [{ kind: "PARAGRAPH", text: marker }] },
      },
    });
    await prisma.pageTranslation.create({
      data: {
        pageId: low.id,
        locale: "tr",
        title: "Valid locale",
        slug: `${marker}-valid-tr`,
        body: marker,
      },
    });
    const valid = await search({ locale: "tr", kind: "PAGE", limit: 1 });
    assert.deepEqual(
      valid.items.map((item) => item.id),
      [low.id],
    );
    assert.equal(valid.hasNext, false);
    check("Public validation precedes page slicing");
    while (requests < 60) assert.equal((await get({ query: "the and" })).status, 200);
    const limited = await get({});
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers["retry-after"]) > 0);
    assert.equal(limited.headers["cache-control"], "no-store");
    check("Dedicated public rate limit and Retry-After");
    console.log(`[RANKED_SEARCH] ${passed}/6 checks passed`);
  } finally {
    try {
      await prisma.page.deleteMany({ where: { id: { in: pageIds } } });
      if (postId)
        await prisma.$transaction(async (tx) => {
          await tx.blogPublishedLocale.deleteMany({ where: { postId } });
          await tx.blogRevision.deleteMany({ where: { postId } });
          await tx.blogPost.delete({ where: { id: postId } });
        });
      if (categoryId) await prisma.blogCategory.delete({ where: { id: categoryId } });
      if (tagId) await prisma.blogTag.delete({ where: { id: tagId } });
      if (authorId) await prisma.blogAuthor.delete({ where: { id: authorId } });
    } finally {
      await disconnectDatabase();
    }
  }
}
main().catch((error: unknown) => {
  console.error("[RANKED_SEARCH] FAIL", {
    completedChecks: passed,
    name: error instanceof Error ? error.name : "Unknown",
    location:
      error instanceof Error
        ? error.stack
            ?.split("\n")
            .find((line) => line.includes("verify-page-ranked-search.ts"))
            ?.trim()
        : undefined,
  });
  process.exitCode = 1;
});
