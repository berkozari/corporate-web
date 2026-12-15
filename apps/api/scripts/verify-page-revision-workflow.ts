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
import { PrismaPageRepository } from "../src/modules/pages/prisma-page.repository.js";
let passed = 0;
function check(label: string) {
  console.log(`[REVISION_WORKFLOW] PASS ${++passed}: ${label}`);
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
          displayName: "Revision workflow smoke",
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
    const slug = `revision-workflow-${randomUUID()}`;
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
    const eventCount = (id: string) => prisma.publicationEvent.count({ where: { revisionId: id } });
    assert.equal((await request(app).get(base)).status, 401);
    for (const actor of [editor, author]) {
      assert.equal((await get(actor.header)).status, 403);
      assert.equal((await create(actor.header)).status, 403);
      assert.equal((await put({}, actor.header)).status, 403);
      assert.equal((await action({}, actor.header)).status, 403);
    }
    assert.equal((await get()).status, 404);
    check("Authentication, CMS permissions and missing revision");
    const results = await Promise.all([create(), create(reviewer.header)]);
    assert.deepEqual(results.map((response) => response.status).sort(), [201, 409]);
    const success = results.find((response) => response.status === 201);
    assert.ok(success);
    let current = read(success, 201);
    const revisionId = current.id;
    assert.equal(current.lockVersion, 0);
    assert.equal(current.snapshot.page.title, "Live English");
    const stored = await prisma.pageRevision.findUniqueOrThrow({ where: { id: revisionId } });
    assert.match(stored.baseLegacyHash ?? "", /^[a-f0-9]{64}$/);
    await assert.rejects(
      prisma.pageRevision.update({ where: { id: revisionId }, data: { updatedAt: new Date() } }),
    );
    check("One working draft allocated atomically from current legacy content");
    const edit = (snapshot: typeof current.snapshot) => ({
      revisionId,
      expectedVersion: current.lockVersion,
      snapshot,
    });
    const transition = (verb: string, note?: string) => ({
      revisionId,
      expectedVersion: current.lockVersion,
      action: verb,
      ...(note ? { note } : {}),
    });
    const snapshot = {
      ...current.snapshot,
      page: { ...current.snapshot.page, title: "New English" },
      translations: [],
    };
    current = read(await put(edit(snapshot)));
    assert.equal(current.lockVersion, 1);
    assert.equal((await put({ ...edit(snapshot), expectedVersion: 0 })).status, 409);
    assert.equal((await action(transition("SUBMIT_FOR_REVIEW"))).status, 409);
    assert.equal(await eventCount(revisionId), 0);
    const live = await request(app).get(`/api/v1/public/pages/en/${slug}`);
    assert.equal(live.status, 200);
    assert.equal(publicPageResponseSchema.parse(live.body).data.title, "Live English");
    check("Draft edits are isolated, stale version rejected, incomplete review blocked");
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
    const complete = {
      ...current.snapshot,
      translations: [
        {
          ...current.snapshot.page,
          locale: "tr" as const,
          title: "Yeni Türkçe",
          slug: `${slug}-tr`,
        },
      ],
      mediaReferences: [{ ownerKey: `page:${page.id}:cover`, mediaAssetId: identity.id }],
    };
    assert.equal(
      (
        await put(
          edit({
            ...complete,
            mediaReferences: [
              { ownerKey: `page:${randomUUID()}:cover`, mediaAssetId: identity.id },
            ],
          }),
        )
      ).status,
      400,
    );
    current = read(await put(edit(complete)));
    const pins = { ownerKey: `page:${page.id}:revision:${revisionId}` };
    assert.equal(await prisma.mediaReference.count({ where: pins }), 1);
    await assert.rejects(requestMediaDeletion(identity.id), { code: "MEDIA_IN_USE" });
    check("Media owner validation and transactional draft media protection");
    assert.equal((await action(transition("APPROVE"), reviewer.header)).status, 409);
    assert.equal((await action(transition("PUBLISH_NOW"))).status, 400);
    current = read(await action(transition("SUBMIT_FOR_REVIEW")));
    assert.equal(current.state, "IN_REVIEW");
    assert.equal((await put(edit(complete))).status, 409);
    assert.equal((await action(transition("REQUEST_CHANGES"), reviewer.header)).status, 400);
    current = read(await action(transition("REQUEST_CHANGES", "Revise headline"), reviewer.header));
    assert.equal(current.state, "DRAFT");
    check("Review state locks edits and rejection requires note");
    current = read(await action(transition("SUBMIT_FOR_REVIEW")));
    current = read(await action(transition("WITHDRAW_REVIEW")));
    assert.equal(current.state, "DRAFT");
    current = read(await action(transition("SUBMIT_FOR_REVIEW")));
    const approval = await Promise.all([
      action(transition("APPROVE"), reviewer.header),
      action(transition("REQUEST_CHANGES", "Concurrent rejection"), admin.header),
    ]);
    assert.deepEqual(approval.map((response) => response.status).sort(), [200, 409]);
    current = read(await get());
    if (current.state === "DRAFT") {
      current = read(await action(transition("SUBMIT_FOR_REVIEW")));
      current = read(await action(transition("APPROVE"), reviewer.header));
    }
    assert.equal(current.state, "APPROVED");
    check("Withdraw and approval/rejection race serialized");
    const events = await prisma.publicationEvent.findMany({ where: { revisionId } });
    assert.equal(events.length, current.lockVersion - 2);
    assert.equal(new Set(events.map((event) => event.revisionVersion)).size, events.length);
    assert.ok(events.every((event) => event.revisionVersion !== null && event.revisionVersion > 2)); // two successful content writes
    assert.ok(events.some((event) => event.action === "APPROVE" && event.actorId === reviewer.id));
    assert.ok(
      events.some(
        (event) => event.note === "Revise headline" && event.action === "REQUEST_CHANGES",
      ),
    );
    assert.equal((await put(edit(complete))).status, 409);
    const stillLive = await request(app).get(`/api/v1/public/pages/en/${slug}`);
    assert.equal(stillLive.status, 200);
    assert.equal(publicPageResponseSchema.parse(stillLive.body).data.title, "Live English");
    check("Atomic event history and approved revision does not publish");
    current = read(await action(transition("REOPEN"), reviewer.header));
    const detached = { ...current.snapshot, mediaReferences: [] };
    current = read(await put(edit(detached)));
    assert.equal(await prisma.mediaReference.count({ where: pins }), 0);
    current = read(await put(edit(complete)));
    assert.equal(await prisma.mediaReference.count({ where: pins }), 1);
    check("Reopening and replacement release or restore pins");
    // Legacy unpublish remains intact until 009.3 cutover. Delete uses the real repository cleanup path.
    await prisma.page.update({
      where: { id: page.id },
      data: { status: "DRAFT", publishedAt: null },
    });
    const deleted = await new PrismaPageRepository(prisma).deleteDraft(page.id);
    assert.equal(deleted.kind, "updated");
    assert.equal(await prisma.pageRevision.count({ where: { id: revisionId } }), 0);
    assert.equal(await eventCount(revisionId), 0);
    assert.equal(await prisma.mediaReference.count({ where: pins }), 0);
    check("Page deletion cleans revision media pins and cascades workflow rows");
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
  assert.equal(passed, 9);
  console.log(`[REVISION_WORKFLOW] ${passed}/9 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[REVISION_WORKFLOW] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    ...(error instanceof assert.AssertionError
      ? { actual: error.actual, expected: error.expected }
      : {}),
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-revision-workflow\.ts:\d+:\d+/)?.[0]
        : undefined,
  });
  process.exitCode = 1;
});
