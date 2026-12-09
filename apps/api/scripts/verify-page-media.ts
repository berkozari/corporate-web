import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { env } from "../src/config/env.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { createMediaIdentity } from "../src/modules/media/media-domain.js";
import { requestMediaDeletion } from "../src/modules/media/media-deletion.js";
import { PageMediaService, pageMediaKeys } from "../src/modules/pages/page-media.service.js";
import { PrismaPageRepository } from "../src/modules/pages/prisma-page.repository.js";
let passed = 0;
function check(label: string) {
  console.log(`[PAGE_MEDIA] PASS: ${label}`);
  passed++;
}
async function main() {
  const db = new URL(env.DATABASE_URL);
  assert.ok(
    env.NODE_ENV !== "production" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(db.hostname) &&
      db.port === "5435" &&
      ["/corporate_web", "/corporate_web_test"].includes(db.pathname),
    "Local database required",
  );
  const pages: string[] = [];
  const assets: string[] = [];
  let userId: string | undefined;
  try {
    await connectDatabase();
    const user = await prisma.user.create({
      data: {
        email: `${randomUUID()}@example.invalid`,
        passwordHash: "non-login-fixture",
        displayName: "Page media smoke",
      },
    });
    userId = user.id;
    const repo = new PrismaPageRepository(prisma);
    const service = new PageMediaService(prisma);
    async function page() {
      const p = await repo.create(
        { title: "Media smoke", slug: `media-smoke-${randomUUID()}`, body: "" },
        user.id,
      );
      pages.push(p.id);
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
    assert.deepEqual(await service.get(id), { coverMediaId: null, ogMediaId: null });
    await assert.rejects(service.get(randomUUID()), { statusCode: 404 });
    check("Empty and missing page lookup");
    assert.deepEqual(await service.update(id, { coverMediaId: a, ogMediaId: a }, user.id), {
      coverMediaId: a,
      ogMediaId: a,
    });
    assert.equal(await prisma.mediaReference.count({ where: { mediaAssetId: a } }), 2);
    await assert.rejects(requestMediaDeletion(a), { code: "MEDIA_IN_USE" });
    check("Two independent references protect shared image");
    for (const bad of [pending, document])
      await assert.rejects(service.update(id, { coverMediaId: b, ogMediaId: bad }, user.id), {
        code: "MEDIA_STATE_CONFLICT",
      });
    await assert.rejects(service.update(id, { ogMediaId: randomUUID() }, user.id), {
      statusCode: 404,
    });
    assert.deepEqual(await service.get(id), { coverMediaId: a, ogMediaId: a });
    check("Invalid media rejects entire patch without side effects");
    assert.deepEqual(await service.update(id, { coverMediaId: b }, user.id), {
      coverMediaId: b,
      ogMediaId: a,
    });
    assert.deepEqual(await service.update(id, { ogMediaId: null }, user.id), {
      coverMediaId: b,
      ogMediaId: null,
    });
    assert.equal(await prisma.mediaReference.count({ where: { mediaAssetId: a } }), 0);
    check("Replacement and partial removal preserve other slot");
    await prisma.page.update({
      where: { id },
      data: { status: "PUBLISHED", publishedAt: new Date() },
    });
    await assert.rejects(service.update(id, { coverMediaId: null }, user.id), {
      code: "PAGE_STATE_CONFLICT",
    });
    assert.equal((await repo.deleteDraft(id)).kind, "conflict");
    await assert.rejects(requestMediaDeletion(b), { code: "MEDIA_IN_USE" });
    check("Published page and media references protected");
    await prisma.page.update({ where: { id }, data: { status: "DRAFT", publishedAt: null } });
    assert.equal((await repo.deleteDraft(id)).kind, "updated");
    assert.equal(await prisma.mediaReference.count({ where: { mediaAssetId: b } }), 0);
    assert.equal((await prisma.mediaAsset.findUniqueOrThrow({ where: { id: b } })).status, "READY");
    check("Page deletion removes references but preserves media");
    const race = await page();
    const candidate = await asset(true);
    const outcomes = await Promise.allSettled([
      service.update(race, { coverMediaId: candidate }, user.id),
      requestMediaDeletion(candidate),
    ]);
    assert.equal(outcomes.filter((result) => result.status === "fulfilled").length, 1);
    const current = await service.get(race);
    const record = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: candidate } });
    if (outcomes[0]?.status === "fulfilled") {
      assert.equal(current.coverMediaId, candidate);
      assert.equal(record.status, "READY");
    } else {
      assert.equal(current.coverMediaId, null);
      assert.equal(record.status, "DELETING");
    }
    check("Concurrent attach and media deletion have one winner");
    const race2 = await page();
    const image = await asset(true);
    const edits = await Promise.allSettled([
      service.update(race2, { ogMediaId: image }, user.id),
      repo.deleteDraft(race2),
    ]);
    assert.equal(edits[1]?.status, "fulfilled");
    assert.equal(await prisma.page.count({ where: { id: race2 } }), 0);
    assert.equal(
      await prisma.mediaReference.count({
        where: { ownerKey: { in: Object.values(pageMediaKeys(race2)) } },
      }),
      0,
    );
    check("Concurrent page deletion cannot leave a dangling reference");
  } finally {
    try {
      await prisma.mediaReference.deleteMany({
        where: {
          mediaAssetId: { in: assets },
          ownerKey: { in: pages.flatMap((id) => Object.values(pageMediaKeys(id))) },
        },
      });
      await prisma.page.deleteMany({ where: { id: { in: pages } } });
      await prisma.mediaAsset.deleteMany({ where: { id: { in: assets } } });
      if (userId) await prisma.user.delete({ where: { id: userId } });
    } finally {
      await disconnectDatabase();
    }
  }
  assert.equal(passed, 8);
  console.log(`[PAGE_MEDIA] ${passed}/8 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[PAGE_MEDIA] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error ? error.stack?.match(/verify-page-media\.ts:\d+:\d+/)?.[0] : undefined,
  });
  process.exitCode = 1;
});
