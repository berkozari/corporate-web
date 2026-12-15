import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import {
  blogPublicationResponseSchema,
  type BlogPublicationCommand,
  type BlogPublicationStatus,
} from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";
import { createMediaIdentity } from "../src/modules/media/media-domain.js";
import { blogAuthorMediaKey, blogPostMediaKey } from "../src/modules/blog/blog-media.js";
import {
  blogRevisionMediaKey,
  hashBlogSource,
} from "../src/modules/blog/blog-publication-policy.js";
import { requestMediaDeletion } from "../src/modules/media/media-deletion.js";
import { AppError } from "../src/utils/app-error.js";
let passed = 0;
const check = (label: string) => console.log(`[BLOG_PUBLICATION] PASS ${++passed}: ${label}`);
const parse = (body: unknown) => blogPublicationResponseSchema.parse(body).data;
const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
function revision(status: BlogPublicationStatus) {
  assert.ok(status.working);
  return status.working;
}
function expected(
  status: BlogPublicationStatus,
  action: "approve" | "publish" | "withdraw",
): BlogPublicationCommand {
  const working = revision(status);
  return { action, revisionId: working.id, expectedVersion: working.version };
}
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
  const prefix = `blog-pub-${randomUUID()}`;
  const users: string[] = [],
    posts: string[] = [],
    authors: string[] = [],
    categories: string[] = [],
    assets: string[] = [];
  try {
    await connectDatabase();
    const passwordHash = await hashPassword(randomUUID());
    async function actor(role: "ADMIN" | "EDITOR") {
      const u = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          displayName: "Blog publication smoke",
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
      return `Bearer ${(await signAccessToken({ userId: u.id, sessionId: session.id, sessionExpiresAt: session.expiresAt })).token}`;
    }
    const admin = await actor("ADMIN"),
      reviewer = await actor("ADMIN"),
      editor = await actor("EDITOR");
    const author = await prisma.blogAuthor.create({
      data: { displayName: "Writer", slug: prefix },
    });
    authors.push(author.id);
    const post = await prisma.blogPost.create({
      data: {
        authorId: author.id,
        title: "English original",
        slug: prefix,
        body: doc("English content"),
      },
    });
    posts.push(post.id);
    const base = `/api/v1/admin/blog-posts/${post.id}`,
      path = `${base}/publication`;
    const app = createApp();
    const get = (p = path, token = admin) => request(app).get(p).set("Authorization", token);
    const command = (data: BlogPublicationCommand, token = admin, p = path) =>
      request(app).post(p).set("Authorization", token).send(data);
    const patch = (p: string, data: object) =>
      request(app).patch(p).set("Authorization", admin).send(data);
    const put = (p: string, data: object) =>
      request(app).put(p).set("Authorization", admin).send(data);
    async function status(p = path) {
      const r = await get(p);
      assert.equal(r.status, 200);
      assert.equal(r.headers["cache-control"], "private, no-store");
      return parse(r.body);
    }
    async function change(data: BlogPublicationCommand, token = admin, p = path) {
      const r = await command(data, token, p);
      assert.equal(r.status, 200);
      return parse(r.body);
    }
    const initial = await status();
    assert.equal((await request(app).get(path)).status, 401);
    assert.equal((await get(path, editor)).status, 403);
    assert.equal(
      (await command({ action: "submit", expectedSourceHash: initial.sourceHash }, editor)).status,
      403,
    );
    assert.equal(
      (await command({ action: "submit", expectedSourceHash: initial.sourceHash })).status,
      409,
    );
    assert.ok(initial.blockers.length);
    assert.equal(await prisma.blogRevision.count({ where: { postId: post.id } }), 0);
    check("Authorization and incomplete draft rejection");
    const translation = {
      locale: "tr",
      title: "Türkçe özgün",
      slug: `${prefix}-tr`,
      body: doc("Türkçe içerik"),
    };
    assert.equal((await put(`${base}/translations/tr`, translation)).status, 200);
    const category = await prisma.blogCategory.create({
      data: { name: "Architecture", slug: prefix },
    });
    categories.push(category.id);
    assert.equal(
      (
        await put(`${base}/relationships`, {
          expected: { categoryIds: [], tagIds: [] },
          next: { categoryIds: [category.id], tagIds: [] },
        })
      ).status,
      200,
    );
    assert.ok((await status()).blockers.length);
    await prisma.blogCategoryTranslation.create({
      data: { categoryId: category.id, locale: "tr", name: "Mimari", slug: `${prefix}-tr` },
    });
    const identity = createMediaIdentity();
    assets.push(identity.id);
    await prisma.mediaAsset.create({
      data: {
        ...identity,
        originalFilename: "fixture.png",
        kind: "IMAGE",
        expectedMimeType: "image/png",
        expectedSizeBytes: 8n,
        uploadExpiresAt: new Date(Date.now() + 600000),
        status: "READY",
        mimeType: "image/png",
        sizeBytes: 8n,
        checksumSha256: "a".repeat(64),
        width: 1,
        height: 1,
      },
    });
    assert.equal((await patch(`${base}/media`, { coverMediaId: identity.id })).status, 200);
    assert.equal(
      (await patch(`/api/v1/admin/blog-authors/${author.id}/media`, { photoMediaId: identity.id }))
        .status,
      200,
    );
    const ready = await status();
    assert.deepEqual(ready.blockers, []);
    assert.equal(
      (await command({ action: "submit", expectedSourceHash: initial.sourceHash })).status,
      409,
    );
    check("Localized taxonomy and source-hash readiness");
    const submitted = await change({ action: "submit", expectedSourceHash: ready.sourceHash });
    const first = revision(submitted);
    assert.equal(first.state, "IN_REVIEW");
    assert.equal(first.number, 1);
    assert.equal(first.snapshot.en.title, "English original");
    assert.equal(first.snapshot.categories[0]?.tr.name, "Mimari");
    assert.equal(first.snapshot.author.photoMediaId, identity.id);
    assert.equal(hashBlogSource(first.snapshot), first.sourceHash);
    assert.equal((await command(expected(submitted, "publish"))).status, 409);
    assert.equal(
      (await command({ action: "submit", expectedSourceHash: ready.sourceHash })).status,
      409,
    );
    assert.equal(
      await prisma.mediaReference.count({
        where: { ownerKey: blogRevisionMediaKey(post.id, first.id), mediaAssetId: identity.id },
      }),
      1,
    );
    assert.equal(await prisma.blogPublishedLocale.count({ where: { postId: post.id } }), 0);
    check("Frozen review snapshot, media pin and state guard");
    const approved = await change(expected(submitted, "approve"), reviewer);
    assert.equal(revision(approved).state, "APPROVED");
    assert.equal((await command(expected(submitted, "approve"), reviewer)).status, 409);
    const published = await change(expected(approved, "publish"));
    assert.equal(published.live?.id, first.id);
    assert.equal(published.working, null);
    const projection = await prisma.blogPublishedLocale.findMany({
      where: { postId: post.id },
      orderBy: { locale: "asc" },
    });
    assert.deepEqual(
      projection.map((r) => [r.locale, r.slug, r.revisionId]),
      [
        ["en", prefix, first.id],
        ["tr", `${prefix}-tr`, first.id],
      ],
    );
    check("Approval version fencing and atomic bilingual publication");
    assert.equal(
      (await patch(base, { title: "New editorial", slug: `${prefix}-next` })).status,
      200,
    );
    assert.equal((await patch(`${base}/media`, { coverMediaId: null })).status, 200);
    assert.equal(
      (await patch(`/api/v1/admin/blog-authors/${author.id}/media`, { photoMediaId: null })).status,
      200,
    );
    assert.equal(
      await prisma.mediaReference.count({ where: { ownerKey: blogPostMediaKey(post.id) } }),
      0,
    );
    await assert.rejects(
      () => requestMediaDeletion(identity.id),
      (e: unknown) => e instanceof AppError && e.code === "MEDIA_IN_USE",
    );
    const original = await prisma.blogRevision.findUniqueOrThrow({ where: { id: first.id } });
    assert.deepEqual(original.snapshot, first.snapshot);
    assert.equal((await status()).live?.id, first.id);
    const next = await change({
      action: "submit",
      expectedSourceHash: (await status()).sourceHash,
    });
    await prisma.blogCategoryTranslation.update({
      where: { categoryId_locale: { categoryId: category.id, locale: "tr" } },
      data: { name: "Yeni mimari" },
    });
    assert.equal((await command(expected(next, "approve"), reviewer)).status, 409);
    const withdrawn = await change(expected(next, "withdraw"));
    assert.equal(withdrawn.working, null);
    assert.equal(withdrawn.live?.id, first.id);
    check("Draft isolation, durable media pin and related-source change rejection");
    // The old English slug is free in editorial tables but is still reserved by the live projection.
    const rival = await prisma.blogPost.create({
      data: { authorId: author.id, title: "Rival", slug: prefix, body: doc("Rival") },
    });
    posts.push(rival.id);
    await prisma.blogPostTranslation.create({
      data: {
        postId: rival.id,
        locale: "tr",
        title: "Rakip",
        slug: `${prefix}-rival-tr`,
        body: doc("Rakip"),
      },
    });
    const rivalPath = `/api/v1/admin/blog-posts/${rival.id}/publication`;
    const rivalReview = await change(
      { action: "submit", expectedSourceHash: (await status(rivalPath)).sourceHash },
      reviewer,
      rivalPath,
    );
    const rivalApproved = await change(expected(rivalReview, "approve"), reviewer, rivalPath);
    assert.equal(
      (await command(expected(rivalApproved, "publish"), reviewer, rivalPath)).status,
      409,
    );
    assert.equal(await prisma.blogPublishedLocale.count({ where: { postId: rival.id } }), 0);
    assert.equal(revision(await status(rivalPath)).state, "APPROVED");
    assert.equal((await status()).live?.id, first.id);
    check("Public slug conflict rolls back both locales and approval state");
    const newReady = await status();
    const attempts = await Promise.all([
      command({ action: "submit", expectedSourceHash: newReady.sourceHash }),
      command({ action: "submit", expectedSourceHash: newReady.sourceHash }, reviewer),
    ]);
    console.log(
      "[BLOG_PUBLICATION_CONCURRENCY]",
      attempts.map((r) => ({
        status: r.status,
        errorCode: r.body?.error?.code,
      })),
    );
    assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 409]);
    const reviewedAgain = await status();
    const approvedAgain = await change(expected(reviewedAgain, "approve"), reviewer);
    await prisma.blogAuthor.update({
      where: { id: author.id },
      data: { displayName: "Changed writer" },
    });
    assert.equal((await command(expected(approvedAgain, "publish"))).status, 409);
    assert.equal((await status()).live?.id, first.id);
    // Restoring identical source content restores the source hash, not the revision version.
    await prisma.blogAuthor.update({ where: { id: author.id }, data: { displayName: "Writer" } });
    const newLive = await change(expected(approvedAgain, "publish"));
    assert.equal(newLive.live?.number, 3);
    assert.ok((await prisma.blogRevision.findUniqueOrThrow({ where: { id: first.id } })).retiredAt);
    assert.equal(
      await prisma.blogPublishedLocale.count({ where: { postId: post.id, slug: prefix } }),
      0,
    );
    check("Concurrent review protection and replacement of live projection");
    assert.ok(newLive.live);
    const unpublish = {
      action: "unpublish",
      revisionId: newLive.live.id,
      expectedVersion: newLive.live.version,
    } as const;
    const unpublished = await change(unpublish);
    assert.equal(unpublished.live, null);
    assert.equal((await command(unpublish)).status, 409);
    assert.equal(await prisma.blogPublishedLocale.count({ where: { postId: post.id } }), 0);
    assert.equal((await request(app).delete(base).set("Authorization", admin)).status, 409);
    assert.equal(
      await prisma.mediaReference.count({
        where: { ownerKey: blogRevisionMediaKey(post.id, first.id) },
      }),
      1,
    );
    assert.equal(await prisma.blogRevision.count({ where: { postId: post.id } }), 3);
    assert.equal((await request(app).get(`/api/v1/public/blog/en/${prefix}`)).status, 404);
    check("Unpublish, immutable history retention, deletion guard and no public route");
  } finally {
    try {
      await prisma.$transaction(async (tx) => {
        const revisions = await tx.blogRevision.findMany({
          where: { postId: { in: posts } },
          select: { id: true, postId: true },
        });
        await tx.mediaReference.deleteMany({
          where: {
            ownerKey: {
              in: [
                ...posts.map(blogPostMediaKey),
                ...authors.map(blogAuthorMediaKey),
                ...revisions.map((r) => blogRevisionMediaKey(r.postId, r.id)),
              ],
            },
          },
        });
        await tx.blogPublishedLocale.deleteMany({ where: { postId: { in: posts } } });
        await tx.blogRevision.deleteMany({ where: { postId: { in: posts } } });
        await tx.blogPost.deleteMany({ where: { id: { in: posts } } });
        await tx.blogCategory.deleteMany({ where: { id: { in: categories } } });
        await tx.blogAuthor.deleteMany({ where: { id: { in: authors } } });
        await tx.mediaAsset.deleteMany({ where: { id: { in: assets } } });
        await tx.user.deleteMany({ where: { id: { in: users } } });
      });
    } finally {
      await disconnectDatabase();
    }
  }
  assert.equal(passed, 8);
  console.log(`[BLOG_PUBLICATION] ${passed}/8 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[BLOG_PUBLICATION] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-blog-publication\.ts:\d+:\d+/)?.[0]
        : undefined,
    ...(error instanceof assert.AssertionError &&
    typeof error.actual === "number" &&
    typeof error.expected === "number"
      ? { actual: error.actual, expected: error.expected }
      : {}),
  });
  process.exitCode = 1;
});
