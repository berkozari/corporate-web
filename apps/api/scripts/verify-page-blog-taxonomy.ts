import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import {
  blogTaxonomyDetailResponseSchema,
  blogTaxonomyListResponseSchema,
  blogCategoryTranslationResponseSchema,
  blogTagTranslationResponseSchema,
  blogPostRelationshipsResponseSchema,
  blogPostListResponseSchema,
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
  console.log(`[BLOG_TAXONOMY] PASS: ${label}`);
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
  const prefix = `taxonomy-smoke-${randomUUID()}`;
  try {
    await connectDatabase();
    const passwordHash = await hashPassword(randomUUID());
    async function user(role: "ADMIN" | "EDITOR" | "AUTHOR") {
      const u = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          displayName: "Blog HTTP smoke",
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
    const admin = await user("ADMIN");
    const editor = await user("EDITOR");
    const authorRole = await user("AUTHOR");
    const app = createApp();
    const categories = "/api/v1/admin/blog-categories";
    const tags = "/api/v1/admin/blog-tags";
    const posts = "/api/v1/admin/blog-posts";
    const get = (path: string, token = admin) => request(app).get(path).set("Authorization", token);
    const post = (path: string, data: object, token = admin) =>
      request(app).post(path).set("Authorization", token).send(data);
    const patch = (path: string, data: object) =>
      request(app).patch(path).set("Authorization", admin).send(data);
    const put = (path: string, data: object, token = admin) =>
      request(app).put(path).set("Authorization", token).send(data);
    const remove = (path: string) => request(app).delete(path).set("Authorization", admin);
    const empty = { categoryIds: [], tagIds: [] };
    const absentRel = `${posts}/${randomUUID()}/relationships`;
    for (const path of [categories, tags, absentRel]) {
      assert.equal((await request(app).get(path)).status, 401);
      for (const actor of [editor, authorRole]) assert.equal((await get(path, actor)).status, 403);
    }
    for (const actor of [editor, authorRole])
      assert.equal((await put(absentRel, { expected: empty, next: empty }, actor)).status, 403);
    check("Authentication and ADMIN-only permissions");
    async function taxonomy(path: string, suffix: string) {
      const payload = {
        name: `${prefix} ${suffix}`,
        slug: `${prefix}-${suffix}`,
        description: "Keep description",
      };
      const response = await post(path, payload);
      assert.equal(response.status, 201);
      const row = blogTaxonomyDetailResponseSchema.parse(response.body).data;
      assert.equal((await post(path, payload)).status, 409);
      const updated = await patch(`${path}/${row.id}`, { name: `${prefix} updated ${suffix}` });
      assert.equal(updated.status, 200);
      assert.equal(
        blogTaxonomyDetailResponseSchema.parse(updated.body).data.description,
        payload.description,
      );
      assert.equal((await patch(`${path}/${row.id}`, {})).status, 400);
      assert.equal((await get(`${path}/${row.id}`)).headers["cache-control"], "private, no-store");
      return row.id;
    }
    const c1 = await taxonomy(categories, "category-one");
    const c2 = await taxonomy(categories, "category-two");
    const t1 = await taxonomy(tags, "tag-one");
    const t2 = await taxonomy(tags, "tag-two");
    check("Category and tag CRUD, uniqueness and PATCH preservation");
    for (const [path, first, second, schema] of [
      [categories, c1, c2, blogCategoryTranslationResponseSchema],
      [tags, t1, t2, blogTagTranslationResponseSchema],
    ] as const) {
      const tr = `${path}/${first}/translations/tr`;
      const data = { locale: "tr", name: `${prefix} Türkçe`, slug: `${prefix}-tr` };
      assert.equal((await get(tr)).status, 404);
      const localized = await put(tr, data);
      assert.equal(localized.status, 200);
      assert.equal(schema.parse(localized.body).data.name, data.name);
      assert.equal((await put(`${path}/${second}/translations/tr`, data)).status, 409);
      assert.equal((await get(`${path}/${first}/translations/en`)).status, 400);
      const translations = await get(`${path}/${first}/translations`);
      assert.equal(translations.status, 200);
      assert.equal(translations.body.data.length, 1);
      const search = await get(`${path}?search=${encodeURIComponent(data.name)}&limit=1`);
      assert.equal(search.status, 200);
      assert.equal(blogTaxonomyListResponseSchema.parse(search.body).data[0]?.id, first);
      assert.equal((await get(`${path}?limit=101`)).status, 400);
      assert.equal((await remove(tr)).status, 204);
      assert.equal((await get(tr)).status, 404);
      assert.equal((await put(tr, data)).status, 200);
    }
    check("Independent EN/TR taxonomy, localized search, pagination and conflicts");
    const author = await prisma.blogAuthor.create({
      data: { displayName: `${prefix} writer`, slug: `${prefix}-writer` },
    });
    const p = await prisma.blogPost.create({
      data: { authorId: author.id, title: `${prefix} post`, slug: `${prefix}-post` },
    });
    const other = await prisma.blogPost.create({
      data: { authorId: author.id, title: `${prefix} other`, slug: `${prefix}-other` },
    });
    const rel = `${posts}/${p.id}/relationships`;
    const state = async () => {
      const response = await get(rel);
      assert.equal(response.status, 200);
      return blogPostRelationshipsResponseSchema.parse(response.body).data;
    };
    assert.deepEqual(await state(), empty);
    assert.equal((await get(absentRel)).status, 404);
    const first = { categoryIds: [c1], tagIds: [t1] };
    const attached = await put(rel, { expected: empty, next: first });
    assert.equal(attached.status, 200);
    assert.deepEqual(blogPostRelationshipsResponseSchema.parse(attached.body).data, first);
    assert.deepEqual(await state(), first);
    assert.equal((await remove(`${categories}/${c1}`)).status, 409);
    assert.equal((await remove(`${tags}/${t1}`)).status, 409);
    const joined = await get(`${posts}?categoryId=${c1}&tagId=${t1}&search=${prefix}`);
    assert.equal(joined.status, 200);
    assert.deepEqual(
      blogPostListResponseSchema.parse(joined.body).data.map((row) => row.id),
      [p.id],
    );
    const absent = await get(`${posts}?categoryId=${c1}&tagId=${t2}&search=${prefix}`);
    assert.equal(absent.status, 200);
    assert.equal(blogPostListResponseSchema.parse(absent.body).data.length, 0);
    check("Relationship attach, restrictive deletion and AND filters");
    const beforeJoin = await prisma.blogPostCategory.findUniqueOrThrow({
      where: { postId_categoryId: { postId: p.id, categoryId: c1 } },
    });
    assert.equal((await put(rel, { expected: empty, next: empty })).status, 409);
    assert.equal(
      (await put(rel, { expected: first, next: { categoryIds: [c2], tagIds: [randomUUID()] } }))
        .status,
      404,
    );
    assert.equal(
      (
        await put(rel, {
          expected: first,
          next: { categoryIds: [c1, c1.toUpperCase()], tagIds: [] },
        })
      ).status,
      400,
    );
    assert.deepEqual(await state(), first);
    const second = { categoryIds: [c1, c2].sort(), tagIds: [t2] };
    assert.equal((await put(rel, { expected: first, next: second })).status, 200);
    assert.deepEqual(await state(), second);
    const retainedJoin = await prisma.blogPostCategory.findUniqueOrThrow({
      where: { postId_categoryId: { postId: p.id, categoryId: c1 } },
    });
    assert.equal(retainedJoin.createdAt.getTime(), beforeJoin.createdAt.getTime());
    check("Atomic rollback, stale-state protection and retained joins");
    const candidates = [
      { categoryIds: [c2], tagIds: [t1] },
      { categoryIds: [c1], tagIds: [t2] },
    ];
    const results = await Promise.all(
      candidates.map((next) => put(rel, { expected: second, next })),
    );
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    const winner = candidates[results.findIndex((r) => r.status === 200)];
    assert.ok(winner);
    assert.deepEqual(await state(), winner);
    const beforeNoop = await prisma.blogPost.findUniqueOrThrow({ where: { id: p.id } });
    assert.equal((await put(rel, { expected: winner, next: winner })).status, 200);
    const afterNoop = await prisma.blogPost.findUniqueOrThrow({ where: { id: p.id } });
    assert.equal(afterNoop.updatedAt.getTime(), beforeNoop.updatedAt.getTime());
    check("Concurrent updates: one wins, one conflicts; no-op is stable");
    assert.equal((await put(rel, { expected: winner, next: empty })).status, 200);
    assert.deepEqual(await state(), empty);
    assert.equal(
      (await put(`${posts}/${other.id}/relationships`, { expected: empty, next: first })).status,
      200,
    );
    assert.equal((await remove(`${posts}/${other.id}`)).status, 204);
    assert.equal(await prisma.blogPostCategory.count({ where: { postId: other.id } }), 0);
    assert.equal(await prisma.blogPostTag.count({ where: { postId: other.id } }), 0);
    check("Clear both sets and post deletion cascades joins");
    for (const [path, ids] of [
      [categories, [c1, c2]],
      [tags, [t1, t2]],
    ] as const)
      for (const id of ids) assert.equal((await remove(`${path}/${id}`)).status, 204);
    assert.equal(await prisma.blogCategoryTranslation.count({ where: { categoryId: c1 } }), 0);
    assert.equal(await prisma.blogTagTranslation.count({ where: { tagId: t1 } }), 0);
    assert.equal((await get(`${categories}/${c1}`)).status, 404);
    assert.equal((await request(app).get("/api/v1/public/blog-categories")).status, 404);
    assert.equal((await request(app).get("/api/v1/public/blog-tags")).status, 404);
    check("Unused taxonomy deletion, translation cascades and no public exposure");
  } finally {
    try {
      await prisma.$transaction(async (tx) => {
        const where = { slug: { startsWith: prefix } };
        await tx.blogPost.deleteMany({ where });
        await tx.blogAuthor.deleteMany({ where });
        await tx.blogCategory.deleteMany({ where });
        await tx.blogTag.deleteMany({ where });
        await tx.user.deleteMany({ where: { id: { in: users } } });
      });
    } finally {
      await disconnectDatabase();
    }
  }
  assert.equal(passed, 8);
  console.log(`[BLOG_TAXONOMY] ${passed}/8 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[BLOG_TAXONOMY] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-blog-taxonomy\.ts:\d+:\d+/)?.[0]
        : undefined,
  });
  process.exitCode = 1;
});
