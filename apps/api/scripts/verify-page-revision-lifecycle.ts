import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import {
  revisionResponseSchema,
  publicPageResponseSchema,
  revisionHistoryResponseSchema,
  revisionArchiveResponseSchema,
  revisionUnpublishResponseSchema,
} from "@corporate-web/contracts";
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
  console.log(`[REVISION_LIFECYCLE] PASS ${++passed}: ${label}`);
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
          displayName: "Revision lifecycle smoke",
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
    const pageBase = `/api/v1/admin/pages/${page.id}`;
    const post = (path: string, body: object, header = admin.header) =>
      request(app).post(path).set("Authorization", header).send(body);
    const read = (response: { status: number; body: unknown }, status = 200) => {
      assert.equal(response.status, status);
      return revisionResponseSchema.parse(response.body).data;
    };
    const publicGet = (locale: string, target: string) =>
      request(app).get(`/api/v1/public/pages/${locale}/${target}`);
    const title = async (locale: string, target: string) => {
      const response = await publicGet(locale, target);
      assert.equal(response.status, 200);
      return publicPageResponseSchema.parse(response.body).data.title;
    };
    const history = async (query = "") => {
      const response = await request(app)
        .get(`${pageBase}/revisions/history${query}`)
        .set("Authorization", admin.header);
      assert.equal(response.status, 200);
      return revisionHistoryResponseSchema.parse(response.body).data;
    };
    const restore = (sourceRevisionId: string, header = admin.header) =>
      post(
        `${pageBase}/revisions/restore`,
        { sourceRevisionId, note: "Restore earlier content" },
        header,
      );
    const archive = (revisionId: string, expectedVersion: number, header = admin.header) =>
      post(
        `${base}/archive`,
        { revisionId, expectedVersion, note: "Retire working draft" },
        header,
      );
    const unpublish = (revisionId: string, expectedVersion: number, header = admin.header) =>
      post(
        `${pageBase}/revisions/published/unpublish`,
        { revisionId, expectedVersion, note: "Retire publication" },
        header,
      );
    assert.equal((await request(app).get(`${pageBase}/revisions/history`)).status, 401);
    for (const actor of [editor, author]) {
      assert.equal(
        (await request(app).get(`${pageBase}/revisions/history`).set("Authorization", actor.header))
          .status,
        403,
      );
      assert.equal((await restore(randomUUID(), actor.header)).status, 403);
    }
    assert.equal((await restore(randomUUID())).status, 404);
    assert.equal(
      (
        await request(app)
          .get(`${pageBase}/revisions/history?limit=51`)
          .set("Authorization", admin.header)
      ).status,
      400,
    );
    check("RBAC, missing source and bounded history");
    let current = read(await post(base, {}), 201);
    const input = () => ({ revisionId: current.id, expectedVersion: current.lockVersion });
    const transition = async (action: string) => {
      current = read(await post(`${base}/transition`, { ...input(), action }, reviewer.header));
    };
    const publish = async () => {
      await transition("SUBMIT_FOR_REVIEW");
      await transition("APPROVE");
      current = read(await post(`${base}/publish`, input(), reviewer.header));
      return current;
    };
    const replace = async (snapshot: typeof current.snapshot) => {
      current = read(
        await request(app)
          .put(base)
          .set("Authorization", admin.header)
          .send({ ...input(), snapshot }),
      );
    };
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
    const original = {
      ...current.snapshot,
      page: { ...current.snapshot.page, title: "First English" },
      translations: current.snapshot.translations.map((t) => ({ ...t, title: "İlk Türkçe" })),
      blocks: [
        {
          sourceBlockId: blockId,
          type: "HERO" as const,
          position: 0,
          schemaVersion: 1 as const,
          isEnabled: true,
          data: { title: "English hero", description: "", mediaId: identity.id, button: null },
          translations: [
            {
              locale: "tr" as const,
              schemaVersion: 1 as const,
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
    await replace(original);
    const first = await publish();
    current = read(await post(base, {}), 201);
    await replace({
      ...current.snapshot,
      page: { ...current.snapshot.page, title: "Second English" },
      translations: current.snapshot.translations.map((t) => ({ ...t, title: "İkinci Türkçe" })),
      blocks: [],
      mediaReferences: [],
    });
    const second = await publish();
    assert.equal(await title("en", slug), "Second English");
    assert.equal(await title("tr", `${slug}-tr`), "İkinci Türkçe");
    await assert.rejects(requestMediaDeletion(identity.id), { code: "MEDIA_IN_USE" });
    const h = await history("?limit=1");
    assert.equal(h.items[0]?.id, second.id);
    assert.equal(h.nextBeforeNumber, second.number);
    assert.equal((await history(`?beforeNumber=${second.number}`)).items[0]?.id, first.id);
    check("Two publications, metadata pagination and historical media protection");
    const pair = await Promise.all([restore(first.id), restore(first.id, reviewer.header)]);
    assert.deepEqual(pair.map((r) => r.status).sort(), [201, 409]);
    const successful = pair.find((r) => r.status === 201);
    assert.ok(successful);
    current = read(successful, 201);
    assert.notEqual(current.id, first.id);
    assert.equal(current.state, "DRAFT");
    assert.deepEqual(current.snapshot, first.snapshot);
    assert.equal(await title("en", slug), "Second English");
    assert.equal((await post(`${base}/publish`, input(), reviewer.header)).status, 409);
    assert.equal(
      await prisma.publicationEvent.count({
        where: { revisionId: current.id, action: "RESTORE_DRAFT" },
      }),
      1,
    );
    assert.equal(
      await prisma.mediaReference.count({
        where: { ownerKey: `page:${page.id}:revision:${current.id}` },
      }),
      1,
    );
    check("Concurrent restoration creates one new private draft with media pins");
    const preview = await post(`${base}/preview-tokens`, {
      ...input(),
      locale: "en",
      ttlSeconds: 300,
    });
    assert.equal(preview.status, 201);
    const token = preview.body.data.token as string;
    assert.equal(
      (await request(app).post("/api/v1/preview/resolve").send({ token, locale: "en" })).status,
      200,
    );
    assert.equal((await unpublish(second.id, second.lockVersion, reviewer.header)).status, 409);
    assert.equal((await archive(current.id, current.lockVersion + 1)).status, 409);
    const archivedResponse = await archive(current.id, current.lockVersion);
    assert.equal(archivedResponse.status, 200);
    const archived = revisionArchiveResponseSchema.parse(archivedResponse.body).data;
    assert.ok(archived.archivedAt);
    assert.equal(archived.lockVersion, current.lockVersion + 1);
    assert.equal((await request(app).get(base).set("Authorization", admin.header)).status, 404);
    assert.equal(
      (await request(app).post("/api/v1/preview/resolve").send({ token, locale: "en" })).status,
      404,
    );
    await assert.rejects(
      prisma.pageRevision.update({
        where: { id: current.id },
        data: { lockVersion: { increment: 1 } },
      }),
    );
    assert.equal(
      await prisma.mediaReference.count({
        where: { ownerKey: `page:${page.id}:revision:${current.id}` },
      }),
      1,
    );
    assert.equal(
      (await history()).items.find((item) => item.id === current.id)?.archivedAt,
      archived.archivedAt,
    );
    check("Archive is terminal, revokes preview and preserves media pins");
    current = read(await restore(first.id), 201);
    await transition("SUBMIT_FOR_REVIEW");
    assert.equal((await archive(current.id, current.lockVersion, reviewer.header)).status, 409);
    await transition("APPROVE");
    current = read(
      await post(
        `${base}/schedule`,
        { ...input(), scheduledAt: new Date(Date.now() + 3600000).toISOString() },
        reviewer.header,
      ),
    );
    const scheduleVersion = current.lockVersion;
    assert.equal((await archive(current.id, scheduleVersion, reviewer.header)).status, 409);
    current = read(await post(`${base}/cancel-schedule`, input(), reviewer.header));
    await transition("REOPEN");
    assert.equal((await archive(current.id, current.lockVersion, reviewer.header)).status, 200);
    const outbox = await prisma.publicationOutbox.findUniqueOrThrow({
      where: {
        revisionId_revisionVersion: { revisionId: current.id, revisionVersion: scheduleVersion },
      },
    });
    assert.equal(outbox.status, "CANCELLED");
    check("Review and scheduled drafts must return to draft before archive");
    current = read(await restore(first.id), 201);
    const restored = await publish();
    assert.equal(await title("en", slug), "First English");
    assert.equal(await title("tr", `${slug}-tr`), "İlk Türkçe");
    assert.deepEqual(
      (await prisma.pageRevision.findUniqueOrThrow({ where: { id: first.id } })).snapshot,
      first.snapshot,
    );
    assert.equal(restored.number > second.number, true);
    check("Restored content passes normal approval and publishes atomically");
    assert.equal((await post(`${pageBase}/unpublish`, {}, reviewer.header)).status, 409);
    assert.equal((await unpublish(second.id, second.lockVersion, reviewer.header)).status, 409);
    const takenDown = await unpublish(restored.id, restored.lockVersion, reviewer.header);
    assert.equal(takenDown.status, 200);
    assert.equal(revisionUnpublishResponseSchema.parse(takenDown.body).data.status, "DRAFT");
    assert.equal((await publicGet("en", slug)).status, 404);
    assert.equal((await publicGet("tr", `${slug}-tr`)).status, 404);
    assert.equal((await unpublish(restored.id, restored.lockVersion, reviewer.header)).status, 409);
    assert.equal(
      await prisma.publicationEvent.count({
        where: { revisionId: restored.id, action: "UNPUBLISH" },
      }),
      1,
    );
    assert.equal(
      (await prisma.pageRevision.findUniqueOrThrow({ where: { id: restored.id } })).state,
      "PUBLISHED",
    );
    assert.equal((await history()).pageStatus, "DRAFT");
    check("Audited unpublish removes both locales without mutating history");
    assert.equal(
      (await request(app).delete(pageBase).set("Authorization", admin.header)).status,
      409,
    );
    assert.equal((await post(`${pageBase}/publish`, {}, admin.header)).status, 409);
    current = read(await restore(second.id), 201);
    assert.equal(current.state, "DRAFT");
    assert.equal((await publicGet("en", slug)).status, 404);
    check("Protected history, legacy bypass and restore after unpublish");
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
  console.log(`[REVISION_LIFECYCLE] ${passed}/8 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[REVISION_LIFECYCLE] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-revision-lifecycle\.ts:\d+:\d+/)?.[0]
        : undefined,
  });
  process.exitCode = 1;
});
