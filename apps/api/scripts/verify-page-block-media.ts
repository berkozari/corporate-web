import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { pageBlockResponseSchema, createDefaultPageBlock } from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";
import { createMediaIdentity } from "../src/modules/media/media-domain.js";
import { requestMediaDeletion } from "../src/modules/media/media-deletion.js";
import { BlockService } from "../src/modules/page-builder/block.service.js";
import { PrismaBlockRepository } from "../src/modules/page-builder/prisma-block.repository.js";
import { PrismaPageRepository } from "../src/modules/pages/prisma-page.repository.js";
import { PrismaPagePublicationRepository } from "../src/modules/pages/page-publication.repository.js";
import { PagePublicationService } from "../src/modules/pages/page-publication.service.js";
import { PageMediaService } from "../src/modules/pages/page-media.service.js";
import { blockMediaOwnerKey } from "../src/modules/page-builder/block-media.js";
let passed = 0;
function check(label: string) {
  passed++;
  console.log(`[PAGE_BLOCK_MEDIA] PASS: ${label}`);
}
async function main() {
  const db = new URL(env.DATABASE_URL);
  const redis = new URL(env.REDIS_URL);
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
  const pages: string[] = [];
  const assets: string[] = [];
  let userId: string | undefined;
  try {
    await connectDatabase();
    const user = await prisma.user.create({
      data: {
        email: `${randomUUID()}@example.invalid`,
        displayName: "Block media smoke",
        passwordHash: await hashPassword(randomUUID()),
        role: "ADMIN",
      },
    });
    userId = user.id;
    const token = generateRefreshToken();
    const session = await prisma.authSession.create({
      data: {
        userId: user.id,
        refreshTokenHash: token.tokenHash,
        expiresAt: new Date(Date.now() + 600000),
      },
    });
    const access = await signAccessToken({
      userId: user.id,
      sessionId: session.id,
      sessionExpiresAt: session.expiresAt,
    });
    const header = `Bearer ${access.token}`;
    const repo = new PrismaPageRepository(prisma);
    const service = new BlockService(new PrismaBlockRepository(prisma));
    async function page() {
      const p = await repo.create(
        { title: "Block media smoke", slug: `block-media-${randomUUID()}`, body: "Legacy body" },
        user.id,
      );
      pages.push(p.id);

      await prisma.pageTranslation.create({
        data: {
          pageId: p.id,
          locale: "tr",
          title: "Türkçe test sayfası",
          slug: p.slug,
          body: "Türkçe test içeriği.",
        },
      });

      return p.id;
    }
    async function asset(ready: boolean, kind: "IMAGE" | "DOCUMENT" = "IMAGE") {
      const identity = createMediaIdentity();
      await prisma.mediaAsset.create({
        data: {
          ...identity,
          originalFilename: "fixture.png",
          kind,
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
    const id = await page();
    const a = await asset(true);
    const b = await asset(true);
    const pending = await asset(false);
    const document = await asset(true, "DOCUMENT");
    const app = createApp();
    const base = `/api/v1/admin/pages/${id}`;
    const post = (body: object) =>
      request(app).post(`${base}/blocks`).set("Authorization", header).send(body);
    const patch = (blockId: string, body: object) =>
      request(app).patch(`${base}/blocks/${blockId}`).set("Authorization", header).send(body);
    const image = (mediaId: string | null) => ({
      type: "IMAGE",
      schemaVersion: 1,
      data: { mediaId, altText: "", caption: "" },
    });
    const gallery = (...ids: string[]) => ({
      type: "GALLERY",
      schemaVersion: 1,
      data: { images: ids.map((mediaId) => ({ mediaId, altText: "", caption: "" })), columns: 3 },
    });
    const refs = (blockId: string) =>
      prisma.mediaReference.findMany({
        where: { ownerKey: blockMediaOwnerKey(id, blockId) },
        select: { mediaAssetId: true },
        orderBy: { mediaAssetId: "asc" },
      });
    const created = await post(image(a));
    assert.equal(created.status, 201);
    const block = pageBlockResponseSchema.parse(created.body).data;
    assert.deepEqual(await refs(block.id), [{ mediaAssetId: a }]);
    await assert.rejects(requestMediaDeletion(a), { code: "MEDIA_IN_USE" });
    check("HTTP attachment protects ready media");
    for (const invalid of [pending, document])
      assert.equal((await patch(block.id, { content: image(invalid) })).status, 409);
    assert.equal((await patch(block.id, { content: image(randomUUID()) })).status, 404);
    assert.deepEqual(await refs(block.id), [{ mediaAssetId: a }]);
    assert.deepEqual((await service.getById(id, block.id)).data, image(a).data);
    check("Invalid media preserves existing content and references");
    const g = await post(gallery(a, b));
    assert.equal(g.status, 201);
    const gb = pageBlockResponseSchema.parse(g.body).data;
    assert.equal((await patch(gb.id, { content: gallery(b, pending) })).status, 409);
    assert.equal((await refs(gb.id)).length, 2);
    assert.equal((await patch(block.id, { content: image(b), isEnabled: false })).status, 200);
    assert.deepEqual(await refs(block.id), [{ mediaAssetId: b }]);
    await assert.rejects(requestMediaDeletion(b), { code: "MEDIA_IN_USE" });
    check("Gallery rollback, replacement and disabled reference retention");
    const blank = await service.create(id, createDefaultPageBlock("HERO"), user.id);

    assert.equal(
      (
        await request(app)
          .post(`${base}/blocks/${gb.id}/translations/tr`)
          .set("Authorization", header)
          .send(gallery(a, b))
      ).status,
      201,
    );

    const publish = () =>
      request(app).post(`${base}/publish`).set("Authorization", header).send({});
    const rejected = await publish();
    assert.equal(rejected.status, 409);
    const publication = new PagePublicationService(new PrismaPagePublicationRepository(prisma));
    await assert.rejects(publication.publish(id, user.id), { code: "PAGE_BLOCK_NOT_READY" });
    assert.equal((await prisma.page.findUniqueOrThrow({ where: { id } })).status, "DRAFT");
    await service.update(id, blank.id, { isEnabled: false }, user.id);
    assert.equal((await publish()).status, 200);
    check("Incomplete enabled blocks block publication; disabled blocks do not");
    assert.equal((await patch(gb.id, { content: gallery(a) })).status, 409);
    assert.equal(
      (await request(app).post(`${base}/unpublish`).set("Authorization", header).send({})).status,
      200,
    );
    await service.delete(id, gb.id, user.id);
    assert.deepEqual(await refs(gb.id), []);
    assert.deepEqual(await refs(block.id), [{ mediaAssetId: b }]);
    check("Published writes rejected; block deletion cleans only its references");
    await new PageMediaService(prisma).update(id, { coverMediaId: a, ogMediaId: b }, user.id);
    assert.equal((await request(app).delete(base).set("Authorization", header)).status, 204);
    assert.equal(
      await prisma.mediaReference.count({ where: { ownerKey: { startsWith: `page:${id}:` } } }),
      0,
    );
    assert.equal(await prisma.pageBlock.count({ where: { pageId: id } }), 0);
    assert.equal((await prisma.mediaAsset.findUniqueOrThrow({ where: { id: b } })).status, "READY");
    check("Page deletion cleans cover, OG and block references without deleting media");
    const race = await page();
    const candidate = await asset(true);
    const outcomes = await Promise.allSettled([
      service.create(race, image(candidate), user.id),
      requestMediaDeletion(candidate),
    ]);
    assert.equal(outcomes.filter((result) => result.status === "fulfilled").length, 1);
    const state = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: candidate } });
    assert.equal(state.status, outcomes[0]?.status === "fulfilled" ? "READY" : "DELETING");
    assert.equal(
      await prisma.mediaReference.count({ where: { mediaAssetId: candidate } }),
      outcomes[0]?.status === "fulfilled" ? 1 : 0,
    );
    check("Concurrent attachment and media deletion have one winner");
    const race2 = await page();
    const candidate2 = await asset(true);
    const edits = await Promise.allSettled([
      service.create(race2, image(candidate2), user.id),
      repo.deleteDraft(race2),
    ]);
    assert.equal(edits[1]?.status, "fulfilled");
    assert.equal(await prisma.page.count({ where: { id: race2 } }), 0);
    assert.equal(
      await prisma.mediaReference.count({ where: { ownerKey: { startsWith: `page:${race2}:` } } }),
      0,
    );
    check("Concurrent block creation and page deletion leave no dangling references");
    const race3 = await page();
    const publishRace = await Promise.allSettled([
      service.create(race3, createDefaultPageBlock("HERO"), user.id),
      publication.publish(race3, user.id),
    ]);
    assert.equal(publishRace.filter((result) => result.status === "fulfilled").length, 1);
    const state3 = await prisma.page.findUniqueOrThrow({ where: { id: race3 } });
    assert.equal(state3.status, publishRace[0]?.status === "fulfilled" ? "DRAFT" : "PUBLISHED");
    assert.equal(
      await prisma.pageBlock.count({ where: { pageId: race3 } }),
      publishRace[0]?.status === "fulfilled" ? 1 : 0,
    );
    check("Concurrent publication and incomplete block creation preserve readiness");
    const broken = await page();
    const imageBlock = await service.create(broken, image(a), user.id);

    assert.equal(
      (
        await request(app)
          .post(`/api/v1/admin/pages/${broken}/blocks/${imageBlock.id}/translations/tr`)
          .set("Authorization", header)
          .send(image(a))
      ).status,
      201,
    );

    // Deliberately simulate inconsistent legacy data in this isolated fixture only.
    await prisma.mediaReference.deleteMany({
      where: { ownerKey: blockMediaOwnerKey(broken, imageBlock.id) },
    });
    await assert.rejects(publication.publish(broken, user.id), { code: "PAGE_BLOCK_NOT_READY" });
    await service.update(broken, imageBlock.id, { content: image(a) }, user.id);
    assert.equal((await publication.publish(broken, user.id)).status, "PUBLISHED");
    check("Publication rejects missing references; resaving repairs them");
  } finally {
    try {
      if (pages.length)
        await prisma.mediaReference.deleteMany({
          where: { OR: pages.map((id) => ({ ownerKey: { startsWith: `page:${id}:` } })) },
        });
      await prisma.page.deleteMany({ where: { id: { in: pages } } });
      await prisma.mediaAsset.deleteMany({ where: { id: { in: assets } } });
      if (userId) await prisma.user.delete({ where: { id: userId } });
    } finally {
      await disconnectDatabase();
    }
  }
  assert.equal(passed, 10);
  console.log(`[PAGE_BLOCK_MEDIA] ${passed}/10 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[PAGE_BLOCK_MEDIA] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-block-media\.ts:\d+:\d+/)?.[0]
        : undefined,
    ...(error instanceof assert.AssertionError &&
    typeof error.actual === "number" &&
    typeof error.expected === "number"
      ? { actual: error.actual, expected: error.expected }
      : {}),
  });
  process.exitCode = 1;
});
