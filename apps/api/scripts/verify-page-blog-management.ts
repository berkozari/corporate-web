import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import {
  blogPostDetailResponseSchema,
  blogPostListResponseSchema,
  blogPostTranslationResponseSchema,
  blogPostTranslationListResponseSchema,
  blogPostMediaResponseSchema,
  blogAuthorDetailResponseSchema,
  blogAuthorListResponseSchema,
  blogAuthorMediaResponseSchema,
} from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";
import { createMediaIdentity } from "../src/modules/media/media-domain.js";
import { blogPostMediaKey, blogAuthorMediaKey } from "../src/modules/blog/blog-media.js";
import { requestMediaDeletion } from "../src/modules/media/media-deletion.js";

let passed = 0;
function check(label: string): void {
  passed++;
  console.log(`[BLOG_MANAGEMENT] PASS: ${label}`);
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
  const prefix = `blog-smoke-${randomUUID()}`;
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
    const authors = "/api/v1/admin/blog-authors";
    const posts = "/api/v1/admin/blog-posts";
    const get = (path: string, header = admin) =>
      request(app).get(path).set("Authorization", header);
    const post = (path: string, data: object, header = admin) =>
      request(app).post(path).set("Authorization", header).send(data);
    const patch = (path: string, data: object, header = admin) =>
      request(app).patch(path).set("Authorization", header).send(data);
    const put = (path: string, data: object) =>
      request(app).put(path).set("Authorization", admin).send(data);
    const remove = (path: string, header = admin) =>
      request(app).delete(path).set("Authorization", header);
    for (const path of [authors, posts]) {
      assert.equal((await request(app).get(path)).status, 401);
      for (const actor of [editor, author]) {
        assert.equal((await get(path, actor)).status, 403);
        assert.equal((await post(path, {}, actor)).status, 403);
        assert.equal((await patch(`${path}/${randomUUID()}`, {}, actor)).status, 403);
        assert.equal((await remove(`${path}/${randomUUID()}`, actor)).status, 403);
      }
    }
    check("Authentication and ADMIN-only permissions");
    const aData = { displayName: `${prefix} Alpha`, slug: `${prefix}-author`, userId: users[0] };
    const aResponse = await post(authors, aData);
    assert.equal(aResponse.status, 201);
    const a = blogAuthorDetailResponseSchema.parse(aResponse.body).data;
    const aPath = `${authors}/${a.id}`;
    assert.equal((await post(authors, aData)).status, 409);
    assert.equal((await post(authors, { ...aData, slug: `${prefix}-duplicate-user` })).status, 409);
    assert.equal(
      (await post(authors, { ...aData, slug: `${prefix}-missing-user`, userId: randomUUID() }))
        .status,
      404,
    );
    const bResponse = await post(authors, {
      displayName: `${prefix} Beta`,
      slug: `${prefix}-inactive`,
      isActive: false,
    });
    assert.equal(bResponse.status, 201);
    const b = blogAuthorDetailResponseSchema.parse(bResponse.body).data;
    assert.equal(b.userId, null);
    const aPatch = await patch(aPath, { displayName: `${prefix} Updated` });
    assert.equal(aPatch.status, 200);
    assert.equal(blogAuthorDetailResponseSchema.parse(aPatch.body).data.userId, users[0]);
    const authorList = await get(`${authors}?search=${prefix}&isActive=false`);
    assert.equal(authorList.status, 200);
    assert.deepEqual(
      blogAuthorListResponseSchema.parse(authorList.body).data.map((row) => row.id),
      [b.id],
    );
    assert.equal((await get(aPath)).headers["cache-control"], "private, no-store");
    check("Author CRUD, filtering and optional unique user link");
    const payload = {
      authorId: a.id,
      title: `${prefix} English`,
      slug: `${prefix}-post`,
      excerpt: "Keep excerpt",
      body: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Keep body" }] }],
      },
      isFeatured: true,
    };
    assert.equal((await post(posts, { ...payload, authorId: b.id })).status, 409);
    assert.equal((await post(posts, { ...payload, authorId: randomUUID() })).status, 404);
    assert.equal((await post(posts, { ...payload, status: "PUBLISHED" })).status, 400);
    const response = await post(posts, payload);
    assert.equal(response.status, 201);
    const p = blogPostDetailResponseSchema.parse(response.body).data;
    const pPath = `${posts}/${p.id}`;
    assert.equal((await post(posts, payload)).status, 409);
    assert.equal((await patch(pPath, { authorId: b.id })).status, 409);
    assert.equal((await remove(aPath)).status, 409);
    const changed = await patch(pPath, { title: `${prefix} Changed`, isFeatured: false });
    assert.equal(changed.status, 200);
    const saved = blogPostDetailResponseSchema.parse(changed.body).data;
    assert.equal(saved.excerpt, payload.excerpt);
    assert.deepEqual(saved.body, payload.body);
    assert.equal(saved.authorId, a.id);
    assert.equal(saved.isFeatured, false);
    check("Post CRUD, PATCH preservation, author assignment and uniqueness");
    const list = await get(`${posts}?authorId=${a.id}&isFeatured=false&limit=1&search=${prefix}`);
    assert.equal(list.status, 200);
    const listed = blogPostListResponseSchema.parse(list.body);
    assert.equal(listed.meta.pagination.total, 1);
    assert.equal(listed.data[0]?.id, p.id);
    assert.ok(!Object.hasOwn(list.body.data[0], "body"));
    assert.equal((await get(`${posts}?limit=101`)).status, 400);
    assert.equal((await patch(pPath, {})).status, 400);
    let nested: object = {};
    for (let depth = 0; depth < 40; depth++) nested = { child: nested };
    assert.equal((await patch(pPath, { body: { type: "doc", content: [nested] } })).status, 400);
    check("Bounded pagination, strict validation and nested JSON rejection");
    const trPath = `${pPath}/translations/tr`;
    assert.equal((await get(trPath)).status, 404);
    const localized = { locale: "tr", title: `${prefix} Türkçe`, slug: `${prefix}-tr` };
    const translated = await put(trPath, localized);
    assert.equal(translated.status, 200);
    assert.equal(
      blogPostTranslationResponseSchema.parse(translated.body).data.title,
      localized.title,
    );
    const trList = await get(`${pPath}/translations`);
    assert.equal(trList.status, 200);
    assert.equal(blogPostTranslationListResponseSchema.parse(trList.body).data.length, 1);
    assert.equal((await get(`${pPath}/translations/en`)).status, 400);
    const trSearch = await get(`${posts}?search=${encodeURIComponent(localized.title)}`);
    assert.equal(trSearch.status, 200);
    assert.equal(blogPostListResponseSchema.parse(trSearch.body).data[0]?.id, p.id);
    assert.equal((await remove(trPath)).status, 204);
    assert.equal((await get(trPath)).status, 404);
    assert.equal((await put(trPath, localized)).status, 200);
    check("Strict Turkish translations, localized search and deletion");
    const unsafeBody = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "unsafe",
              marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }],
            },
          ],
        },
      ],
    };
    assert.equal(
      (await post(posts, { ...payload, slug: `${prefix}-unsafe`, body: unsafeBody })).status,
      400,
    );
    assert.equal((await patch(pPath, { body: unsafeBody })).status, 400);
    assert.equal((await put(trPath, { ...localized, body: unsafeBody })).status, 400);
    assert.deepEqual(
      blogPostDetailResponseSchema.parse((await get(pPath)).body).data.body,
      payload.body,
    );
    assert.deepEqual(blogPostTranslationResponseSchema.parse((await get(trPath)).body).data.body, {
      type: "doc",
      content: [],
    });
    const safeBody = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "<script>literal</script>" },
            {
              type: "text",
              text: "Safe link",
              marks: [{ type: "link", attrs: { href: "/en/blog" } }],
            },
          ],
        },
      ],
    };
    const safeWrite = await patch(pPath, { body: safeBody });
    assert.equal(safeWrite.status, 200);
    assert.deepEqual(blogPostDetailResponseSchema.parse(safeWrite.body).data.body, safeBody);
    check(
      "Rich text allowlist rejects unsafe create, PATCH and TR writes without changing stored data",
    );
    const ready = await asset(true);
    const pending = await asset(false);
    const cover = `${pPath}/media`;
    const photo = `${aPath}/media`;
    const coverWrite = await patch(cover, { coverMediaId: ready });
    assert.equal(coverWrite.status, 200);
    assert.equal(blogPostMediaResponseSchema.parse(coverWrite.body).data.coverMediaId, ready);
    assert.equal((await patch(cover, { coverMediaId: pending })).status, 409);
    const coverRead = await get(cover);
    assert.equal(coverRead.status, 200);
    assert.equal(blogPostMediaResponseSchema.parse(coverRead.body).data.coverMediaId, ready);
    const photoWrite = await patch(photo, { photoMediaId: ready });
    assert.equal(photoWrite.status, 200);
    assert.equal(blogAuthorMediaResponseSchema.parse(photoWrite.body).data.photoMediaId, ready);
    await assert.rejects(() => requestMediaDeletion(ready), { code: "MEDIA_IN_USE" });
    assert.equal((await patch(photo, { photoMediaId: null })).status, 200);
    await assert.rejects(() => requestMediaDeletion(ready), { code: "MEDIA_IN_USE" });
    assert.equal((await patch(photo, { photoMediaId: ready })).status, 200);
    check("Transactional cover and photo references, READY guard and deletion protection");
    assert.equal((await patch(aPath, { isActive: false })).status, 200);
    assert.equal((await patch(pPath, { title: `${prefix} Existing` })).status, 200);
    assert.equal((await post(posts, { ...payload, slug: `${prefix}-inactive-post` })).status, 409);
    assert.equal((await patch(aPath, { userId: null })).status, 200);
    assert.equal((await get(pPath)).status, 200);
    assert.equal((await request(app).get("/api/v1/public/blog-posts")).status, 404);
    check("Inactive author policy, unlink and no public exposure");
    assert.equal((await remove(pPath)).status, 204);
    assert.equal(await prisma.blogPostTranslation.count({ where: { postId: p.id } }), 0);
    assert.equal(
      await prisma.mediaReference.count({ where: { ownerKey: blogPostMediaKey(p.id) } }),
      0,
    );
    assert.equal((await get(pPath)).status, 404);
    assert.equal((await remove(aPath)).status, 204);
    assert.equal(
      await prisma.mediaReference.count({ where: { ownerKey: blogAuthorMediaKey(a.id) } }),
      0,
    );
    assert.equal((await remove(`${authors}/${b.id}`)).status, 204);
    assert.ok(await prisma.mediaAsset.findUnique({ where: { id: ready } }));
    check("Cascade deletion and reference cleanup without deleting media assets");
  } finally {
    try {
      const posts = await prisma.blogPost.findMany({
        where: { slug: { startsWith: prefix } },
        select: { id: true },
      });
      const authors = await prisma.blogAuthor.findMany({
        where: { slug: { startsWith: prefix } },
        select: { id: true },
      });
      await prisma.$transaction(async (tx) => {
        await tx.mediaReference.deleteMany({
          where: {
            ownerKey: {
              in: [
                ...posts.map((row) => blogPostMediaKey(row.id)),
                ...authors.map((row) => blogAuthorMediaKey(row.id)),
              ],
            },
          },
        });
        await tx.blogPost.deleteMany({ where: { id: { in: posts.map((row) => row.id) } } });
        await tx.blogAuthor.deleteMany({ where: { id: { in: authors.map((row) => row.id) } } });
        await tx.mediaAsset.deleteMany({ where: { id: { in: assets } } });
        await tx.user.deleteMany({ where: { id: { in: users } } });
      });
    } finally {
      await disconnectDatabase();
    }
  }
  assert.equal(passed, 9);
  console.log(`[BLOG_MANAGEMENT] ${passed}/9 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[BLOG_MANAGEMENT] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-blog-management\.ts:\d+:\d+/)?.[0]
        : undefined,
  });
  process.exitCode = 1;
});
