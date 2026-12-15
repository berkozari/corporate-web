import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { revisionResponseSchema, publicPageResponseSchema } from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";
import { createMediaIdentity } from "../src/modules/media/media-domain.js";
import { requestMediaDeletion } from "../src/modules/media/media-deletion.js";
let passed = 0;
function check(label: string) {
  console.log(`[REVISION_PUBLICATION] PASS ${++passed}: ${label}`);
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
    "Local infrastructure only",
  );
  assert.ok(
    process.env.PAGE_SMOKE_CSRF_KEY && env.AUTH_CSRF_SECRET === process.env.PAGE_SMOKE_CSRF_KEY,
    "Use isolated runner",
  );
  const users: string[] = [],
    pages: string[] = [],
    assets: string[] = [];
  try {
    await connectDatabase();
    const passwordHash = await hashPassword(randomUUID());
    async function user(role: "ADMIN" | "EDITOR" | "AUTHOR") {
      const u = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          displayName: "Revision publication smoke",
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
      return { id: u.id, header: `Bearer ${access.token}` };
    }
    const admin = await user("ADMIN"),
      reviewer = await user("ADMIN"),
      editor = await user("EDITOR"),
      author = await user("AUTHOR");
    const slug = `revision-publication-${randomUUID()}`;
    const page = await prisma.page.create({
      data: {
        title: "Live English",
        slug,
        body: "Original",
        status: "PUBLISHED",
        publishedAt: new Date(),
        createdById: admin.id,
        updatedById: admin.id,
      },
    });
    pages.push(page.id);
    await prisma.pageTranslation.create({
      data: {
        pageId: page.id,
        locale: "tr",
        title: "Canlı Türkçe",
        slug: `${slug}-tr`,
        body: "Orijinal",
      },
    });
    const app = createApp();
    const base = `/api/v1/admin/pages/${page.id}/revisions/working`;
    const get = (header = admin.header) => request(app).get(base).set("Authorization", header);
    const create = (header = admin.header) =>
      request(app).post(base).set("Authorization", header).send({});
    const put = (body: object, header = admin.header) =>
      request(app).put(base).set("Authorization", header).send(body);
    const action = (body: object, header = admin.header) =>
      request(app).post(`${base}/transition`).set("Authorization", header).send(body);
    const read = (response: { status: number; body: unknown }, status = 200) => {
      assert.equal(response.status, status);
      return revisionResponseSchema.parse(response.body).data;
    };
    const pageBase = `/api/v1/admin/pages/${page.id}`;
    const latest = () =>
      request(app).get(`${pageBase}/revisions/published/latest`).set("Authorization", admin.header);
    const publish = (body: object, header = admin.header) =>
      request(app).post(`${base}/publish`).set("Authorization", header).send(body);
    const legacyPublish = (id = page.id) =>
      request(app).post(`/api/v1/admin/pages/${id}/publish`).set("Authorization", admin.header);
    const publicGet = (locale: string, target: string) =>
      request(app).get(`/api/v1/public/pages/${locale}/${target}`);
    const publicTitle = async (locale: string, target: string) => {
      const response = await publicGet(locale, target);
      assert.equal(response.status, 200);
      return publicPageResponseSchema.parse(response.body).data.title;
    };
    assert.equal((await request(app).post(`${base}/publish`).send({})).status, 401);
    for (const actor of [editor, author])
      assert.equal((await publish({}, actor.header)).status, 403);
    assert.equal((await latest()).status, 404);
    let current = read(await create(), 201);
    const input = () => ({ revisionId: current.id, expectedVersion: current.lockVersion });
    const transition = async (verb: string) => {
      current = read(await action({ ...input(), action: verb }, reviewer.header));
    };
    assert.equal((await publish(input())).status, 409);
    assert.equal((await publish({ ...input(), state: "PUBLISHED" })).status, 400);
    check("Authentication, strict input and approval gate");
    const identity = createMediaIdentity();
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
    assets.push(identity.id);
    const blockId = randomUUID();
    const enSlug = `${slug}-new`,
      trSlug = `${slug}-yeni`;
    const snapshot = {
      ...current.snapshot,
      page: { ...current.snapshot.page, title: "New English", slug: enSlug },
      translations: [
        { ...current.snapshot.page, locale: "tr" as const, title: "Yeni Türkçe", slug: trSlug },
      ],
      blocks: [
        {
          sourceBlockId: blockId,
          type: "HERO",
          position: 0,
          schemaVersion: 1,
          isEnabled: true,
          data: { title: "English hero", description: "", mediaId: identity.id, button: null },
          translations: [
            {
              locale: "tr",
              schemaVersion: 1,
              data: { title: "Türkçe hero", description: "", mediaId: identity.id, button: null },
            },
          ],
        },
      ],
      mediaReferences: [
        { ownerKey: `page:${page.id}:block:${blockId}`, mediaAssetId: identity.id },
        { ownerKey: `page:${page.id}:block:${blockId}:locale:tr`, mediaAssetId: identity.id },
      ],
    };
    current = read(await put({ ...input(), snapshot }));
    await transition("SUBMIT_FOR_REVIEW");
    assert.equal((await publish(input())).status, 409);
    await transition("APPROVE");
    assert.equal(await publicTitle("en", slug), "Live English");
    assert.equal((await publicGet("en", enSlug)).status, 404);
    check("Approved content remains private before publication");
    assert.equal(
      (await publish({ ...input(), expectedVersion: current.lockVersion - 1 })).status,
      409,
    );
    const pin = { ownerKey: `page:${page.id}:revision:${current.id}` };
    await prisma.mediaReference.deleteMany({ where: pin });
    assert.equal((await publish(input())).status, 409);
    assert.equal(await publicTitle("en", slug), "Live English");
    await prisma.mediaReference.create({ data: { ...pin, mediaAssetId: identity.id } });
    check("Stale version and missing pin fail without changing live content");
    const other = await prisma.page.create({
      data: { title: "Conflicting slug", slug: enSlug, body: "" },
    });
    pages.push(other.id);
    assert.equal((await publish(input())).status, 409);
    assert.equal((await get()).status, 200);
    assert.equal(read(await get()).state, "APPROVED");
    assert.equal(await publicTitle("en", slug), "Live English");
    assert.equal(await prisma.pageBlock.count({ where: { pageId: page.id } }), 0);
    assert.equal(
      await prisma.publicationEvent.count({
        where: { revisionId: current.id, action: "PUBLISH_NOW" },
      }),
      0,
    );
    await prisma.page.update({ where: { id: other.id }, data: { slug: `${slug}-other` } });
    await prisma.pageTranslation.create({
      data: { pageId: other.id, locale: "tr", title: "Conflict", slug: trSlug, body: "" },
    });
    assert.equal((await publish(input())).status, 409);
    assert.equal(await publicTitle("en", slug), "Live English");
    await prisma.pageTranslation.deleteMany({ where: { pageId: other.id } });
    await prisma.pageBlock.create({
      data: { id: blockId, pageId: other.id, position: 0, type: "SPACER", data: { size: "MD" } },
    });
    assert.equal((await publish(input())).status, 409);
    assert.equal(await publicTitle("en", slug), "Live English");
    assert.equal(
      await prisma.publicationEvent.count({
        where: { revisionId: current.id, action: "PUBLISH_NOW" },
      }),
      0,
    );
    await prisma.page.delete({ where: { id: other.id } });
    check("EN/TR slug and cross-page block identity conflicts roll back projection and event");
    const responses = await Promise.all([publish(input()), publish(input(), reviewer.header)]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
    const success = responses.find((r) => r.status === 200);
    assert.ok(success);
    current = read(success);
    assert.equal(current.state, "PUBLISHED");
    assert.equal((await get()).status, 404);
    assert.equal(read(await latest()).id, current.id);
    assert.equal(await publicTitle("en", enSlug), "New English");
    assert.equal(await publicTitle("tr", trSlug), "Yeni Türkçe");
    assert.equal((await publicGet("en", slug)).status, 404);
    const live = publicPageResponseSchema.parse((await publicGet("tr", trSlug)).body).data;
    assert.equal(live.blocks.length, 1);
    assert.equal(await prisma.pageBlockTranslation.count({ where: { blockId } }), 1);
    assert.equal(
      await prisma.publicationEvent.count({
        where: { revisionId: current.id, action: "PUBLISH_NOW" },
      }),
      1,
    );
    const first = await prisma.pageRevision.findUniqueOrThrow({ where: { id: current.id } });
    assert.equal(
      (await prisma.page.findUniqueOrThrow({ where: { id: page.id } })).publishedAt?.getTime(),
      first.publishedAt?.getTime(),
    );
    check("Concurrent publish activates exactly one EN/TR snapshot and event");
    await assert.rejects(
      prisma.pageRevision.update({
        where: { id: first.id },
        data: { lockVersion: { increment: 1 } },
      }),
    );
    current = read(await create(), 201);
    assert.equal(current.snapshot.page.slug, enSlug);
    current = read(
      await put({
        ...input(),
        snapshot: {
          ...current.snapshot,
          page: { ...current.snapshot.page, title: "Third English" },
          blocks: [],
          mediaReferences: [],
        },
      }),
    );
    await transition("SUBMIT_FOR_REVIEW");
    await transition("APPROVE");
    current = read(await publish(input()));
    assert.equal(await publicTitle("en", enSlug), "Third English");
    assert.deepEqual(
      (await prisma.pageRevision.findUniqueOrThrow({ where: { id: first.id } })).snapshot,
      first.snapshot,
    );
    assert.equal(
      await prisma.mediaReference.count({
        where: { ownerKey: `page:${page.id}:revision:${first.id}` },
      }),
      1,
    );
    assert.equal(
      await prisma.mediaReference.count({
        where: { ownerKey: `page:${page.id}:block:${blockId}` },
      }),
      0,
    );
    await assert.rejects(requestMediaDeletion(identity.id), { code: "MEDIA_IN_USE" });
    check("Second publication retains immutable history and old revision media");
    const draft = await prisma.page.create({
      data: { title: "Draft source", slug: `${slug}-draft`, body: "" },
    });
    pages.push(draft.id);
    await prisma.pageTranslation.create({
      data: { pageId: draft.id, locale: "tr", title: "Taslak", slug: `${slug}-draft-tr`, body: "" },
    });
    const draftBase = `/api/v1/admin/pages/${draft.id}/revisions/working`;
    const d = read(
      await request(app).post(draftBase).set("Authorization", admin.header).send({}),
      201,
    );
    assert.equal((await legacyPublish(draft.id)).status, 409);
    let version = d.lockVersion;
    for (const verb of ["SUBMIT_FOR_REVIEW", "APPROVE"]) {
      const r = read(
        await request(app)
          .post(`${draftBase}/transition`)
          .set("Authorization", admin.header)
          .send({ revisionId: d.id, expectedVersion: version, action: verb }),
      );
      version = r.lockVersion;
    }
    await prisma.page.update({ where: { id: draft.id }, data: { title: "Changed source" } });
    assert.equal(
      (
        await request(app)
          .post(`${draftBase}/publish`)
          .set("Authorization", admin.header)
          .send({ revisionId: d.id, expectedVersion: version })
      ).status,
      409,
    );
    assert.equal(
      (await prisma.page.findUniqueOrThrow({ where: { id: draft.id } })).status,
      "DRAFT",
    );
    check("Legacy publication bypass and source drift rejected");
    // Restore only this test fixture's original source; real conflicts need an explicit recovery workflow.
    await prisma.page.update({ where: { id: draft.id }, data: { title: "Draft source" } });
    const firstPublish = read(
      await request(app)
        .post(`${draftBase}/publish`)
        .set("Authorization", admin.header)
        .send({ revisionId: d.id, expectedVersion: version }),
    );
    assert.equal(firstPublish.state, "PUBLISHED");
    assert.equal(await publicTitle("en", draft.slug), "Draft source");
    check("First publication of a previously draft page");
  } finally {
    try {
      for (const id of pages)
        await prisma.$transaction(async (tx) => {
          await tx.mediaReference.deleteMany({
            where: { ownerKey: { startsWith: `page:${id}:` } },
          });
          await tx.page.deleteMany({ where: { id } });
        });
      if (assets.length) await prisma.mediaAsset.deleteMany({ where: { id: { in: assets } } });
      if (users.length) await prisma.user.deleteMany({ where: { id: { in: users } } });
    } finally {
      await disconnectDatabase();
    }
  }
  assert.equal(passed, 8);
  console.log(`[REVISION_PUBLICATION] ${passed}/8 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[REVISION_PUBLICATION] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    ...(error instanceof assert.AssertionError
      ? { actual: error.actual, expected: error.expected }
      : {}),
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-revision-publication\.ts:\d+:\d+/)?.[0]
        : undefined,
  });
  process.exitCode = 1;
});
