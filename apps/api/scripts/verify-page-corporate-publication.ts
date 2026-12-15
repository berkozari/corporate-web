import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import {
  corporateEditorialKinds,
  revisionResponseSchema,
  publicPageResponseSchema,
  type CorporateEditorialKind,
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
  console.log(`[CORPORATE_PUBLICATION] PASS ${++passed}: ${label}`);
}
async function main() {
  const db = new URL(env.DATABASE_URL),
    redis = new URL(env.REDIS_URL);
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
  const ids = Object.fromEntries(
    corporateEditorialKinds.map((kind) => [kind, randomUUID()]),
  ) as Record<CorporateEditorialKind, string>;
  const hidden = randomUUID(),
    missingTranslation = randomUUID(),
    second = randomUUID(),
    pageId = randomUUID(),
    identity = createMediaIdentity();
  const users: string[] = [];
  const prefix = `corporate-pub-${randomUUID()}`;
  const ownerKey = `corporate:service:${ids.services}:cover`;
  try {
    await connectDatabase();
    const passwordHash = await hashPassword(randomUUID());
    async function user(role: "ADMIN" | "EDITOR" | "AUTHOR") {
      const u = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          displayName: "Corporate publication smoke",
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
    await prisma.page.create({
      data: {
        id: pageId,
        title: "Live EN",
        slug: prefix,
        body: "Original",
        status: "PUBLISHED",
        publishedAt: new Date(),
        createdById: admin.id,
        updatedById: admin.id,
        translations: {
          create: { locale: "tr", title: "Live TR", slug: `${prefix}-tr`, body: "Original TR" },
        },
      },
    });
    const visible = { isVisible: true, isFeatured: true, position: 10 };
    const common = {
      title: "Service EN",
      slug: `${prefix}-service`,
      summary: "English summary",
      body: "English body",
    };
    await prisma.service.create({
      data: {
        id: ids.services,
        ...common,
        ...visible,
        translations: {
          create: {
            locale: "tr",
            title: "Service TR",
            slug: `${prefix}-service-tr`,
            summary: "Turkish summary",
            body: "Turkish body",
          },
        },
      },
    });
    await prisma.service.create({
      data: {
        id: second,
        ...common,
        title: "First by position",
        slug: `${prefix}-second`,
        ...visible,
        position: 0,
        translations: {
          create: {
            locale: "tr",
            title: "First TR",
            slug: `${prefix}-second-tr`,
            summary: "First TR summary",
          },
        },
      },
    });
    await prisma.service.create({
      data: { id: hidden, ...common, slug: `${prefix}-hidden`, isVisible: false },
    });
    await prisma.service.create({
      data: { id: missingTranslation, ...common, slug: `${prefix}-missing-tr`, isVisible: true },
    });
    await prisma.client.create({
      data: {
        id: ids.clients,
        name: "Client EN",
        description: "EN description",
        ...visible,
        translations: {
          create: { locale: "tr", name: "Client TR", description: "TR description" },
        },
      },
    });
    await prisma.project.create({
      data: {
        id: ids.projects,
        title: "Project EN",
        slug: `${prefix}-project`,
        summary: "EN project",
        clientId: ids.clients,
        ...visible,
        translations: {
          create: {
            locale: "tr",
            title: "Project TR",
            slug: `${prefix}-project-tr`,
            summary: "TR project",
          },
        },
      },
    });
    await prisma.caseStudy.create({
      data: {
        id: ids["case-studies"],
        title: "Case EN",
        slug: `${prefix}-case`,
        projectId: ids.projects,
        problem: "EN problem",
        solution: "EN solution",
        outcome: "EN outcome",
        ...visible,
        translations: {
          create: {
            locale: "tr",
            title: "Case TR",
            slug: `${prefix}-case-tr`,
            problem: "TR problem",
            solution: "TR solution",
            outcome: "TR outcome",
          },
        },
      },
    });
    await prisma.teamMember.create({
      data: {
        id: ids["team-members"],
        name: "Shared Name",
        role: "EN role",
        ...visible,
        translations: { create: { locale: "tr", role: "TR role" } },
      },
    });
    await prisma.faq.create({
      data: {
        id: ids.faqs,
        question: "EN question",
        answer: "EN answer",
        ...visible,
        translations: { create: { locale: "tr", question: "TR question", answer: "TR answer" } },
      },
    });
    await prisma.testimonial.create({
      data: {
        id: ids.testimonials,
        authorName: "Shared Author",
        quote: "EN quote",
        clientId: ids.clients,
        ...visible,
        translations: { create: { locale: "tr", quote: "TR quote" } },
      },
    });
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
    await prisma.mediaReference.create({ data: { ownerKey, mediaAssetId: identity.id } });
    const app = createApp(),
      base = `/api/v1/admin/pages/${pageId}/revisions/working`;
    const read = (response: { status: number; body: unknown }, status = 200) => {
      assert.equal(response.status, status);
      return revisionResponseSchema.parse(response.body).data;
    };
    let current = read(
      await request(app).post(base).set("Authorization", admin.header).send({}),
      201,
    );
    const input = () => ({ revisionId: current.id, expectedVersion: current.lockVersion });
    const body = (kind: CorporateEditorialKind, selected: string[], featuredOnly = false) => ({
      ...input(),
      kind,
      ids: selected,
      featuredOnly,
    });
    const imp = (payload: object, header = admin.header) =>
      request(app).post(`${base}/import-corporate`).set("Authorization", header).send(payload);
    const get = () => request(app).get(base).set("Authorization", admin.header);
    const pub = async (locale: "en" | "tr") => {
      const response = await request(app).get(
        `/api/v1/public/pages/${locale}/${locale === "en" ? prefix : `${prefix}-tr`}`,
      );
      assert.equal(response.status, 200);
      return publicPageResponseSchema.parse(response.body).data;
    };
    assert.equal(
      (
        await request(app)
          .post(`${base}/import-corporate`)
          .send(body("services", [ids.services]))
      ).status,
      401,
    );
    for (const actor of [editor, author])
      assert.equal((await imp(body("services", [ids.services]), actor.header)).status, 403);
    assert.equal((await imp(body("services", [ids.services, ids.services]))).status, 400);
    check("Authentication, RBAC and strict request validation");
    for (const [selected, status] of [
      [[ids.services, hidden], 409],
      [[ids.services, missingTranslation], 409],
      [[ids.services, randomUUID()], 404],
    ] as const)
      assert.equal((await imp(body("services", [...selected]))).status, status);
    assert.deepEqual(read(await get()), current);
    check("Missing, hidden or untranslated record aborts entire import");
    await prisma.service.update({ where: { id: second }, data: { isFeatured: false } });
    assert.equal((await imp(body("services", [ids.services, second], true))).status, 409);
    assert.deepEqual(read(await get()), current);
    const stale = body("services", [ids.services]);
    const response = await imp(body("services", [ids.services, second]));
    assert.match(response.headers["cache-control"], /no-store/);
    current = read(response);
    assert.equal(current.snapshot.blocks.length, 3);
    assert.match(JSON.stringify(current.snapshot.blocks[0]?.data), /First by position/);
    assert.equal((await imp(stale)).status, 409);
    check("Featured eligibility, deterministic ordering and stale revision version");
    for (const kind of corporateEditorialKinds)
      if (kind !== "services") current = read(await imp(body(kind, [ids[kind]])));
    assert.equal(current.snapshot.blocks.length, 9);
    assert.ok(current.snapshot.blocks.every((block) => block.translations.length === 1));
    assert.equal(current.snapshot.blocks.filter((block) => block.type === "FAQ").length, 1);
    assert.match(JSON.stringify(current.snapshot.blocks), /TR role/);
    check("All seven modules mapped to bilingual blocks");
    assert.equal((await pub("en")).blocks.length, 0);
    assert.equal((await pub("tr")).blocks.length, 0);
    assert.equal(
      (await request(app).post(`${base}/publish`).set("Authorization", admin.header).send(input()))
        .status,
      409,
    );
    const pin = `page:${pageId}:revision:${current.id}`;
    assert.equal(
      await prisma.mediaReference.count({ where: { ownerKey: pin, mediaAssetId: identity.id } }),
      1,
    );
    await prisma.mediaReference.deleteMany({ where: { ownerKey } });
    await assert.rejects(() => requestMediaDeletion(identity.id), { code: "MEDIA_IN_USE" });
    check("Draft isolation, approval gate and detached source media still pinned");
    const transition = async (action: string) => {
      current = read(
        await request(app)
          .post(`${base}/transition`)
          .set("Authorization", reviewer.header)
          .send({ ...input(), action }),
      );
    };
    await transition("SUBMIT_FOR_REVIEW");
    assert.equal((await imp(body("services", [ids.services]))).status, 409);
    await transition("APPROVE");
    assert.equal((await pub("en")).blocks.length, 0);
    await prisma.service.update({
      where: { id: ids.services },
      data: { title: "Source changed", isVisible: false },
    });
    current = read(
      await request(app).post(`${base}/publish`).set("Authorization", admin.header).send(input()),
    );
    const en = await pub("en"),
      tr = await pub("tr");
    assert.equal(current.state, "PUBLISHED");
    assert.equal(en.blocks.length, 9);
    assert.equal(tr.blocks.length, 9);
    assert.match(JSON.stringify(en.blocks), /Service EN/);
    assert.doesNotMatch(JSON.stringify(en.blocks), /Source changed|Turkish summary/);
    assert.match(JSON.stringify(tr.blocks), /Service TR/);
    assert.doesNotMatch(JSON.stringify(tr.blocks), /English summary/);
    check("Review, approval and atomic bilingual public projection from captured snapshot");
    await prisma.service.delete({ where: { id: ids.services } });
    assert.deepEqual(await pub("en"), en);
    assert.deepEqual(await pub("tr"), tr);
    await assert.rejects(() => requestMediaDeletion(identity.id), { code: "MEDIA_IN_USE" });
    check("Source deletion cannot mutate published content or release published media");
  } finally {
    try {
      await prisma.$transaction(async (tx) => {
        await tx.mediaReference.deleteMany({
          where: { OR: [{ ownerKey }, { ownerKey: { startsWith: `page:${pageId}:` } }] },
        });
        await tx.page.deleteMany({ where: { id: pageId } });
        await tx.caseStudy.deleteMany({ where: { id: ids["case-studies"] } });
        await tx.project.deleteMany({ where: { id: ids.projects } });
        await tx.testimonial.deleteMany({ where: { id: ids.testimonials } });
        await tx.client.deleteMany({ where: { id: ids.clients } });
        await tx.teamMember.deleteMany({ where: { id: ids["team-members"] } });
        await tx.faq.deleteMany({ where: { id: ids.faqs } });
        await tx.service.deleteMany({
          where: { id: { in: [ids.services, hidden, missingTranslation, second] } },
        });
        await tx.mediaAsset.deleteMany({ where: { id: identity.id } });
        await tx.user.deleteMany({ where: { id: { in: users } } });
      });
    } finally {
      await disconnectDatabase();
    }
  }
  assert.equal(passed, 7);
  console.log(`[CORPORATE_PUBLICATION] ${passed}/7 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[CORPORATE_PUBLICATION] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    ...(error instanceof assert.AssertionError
      ? { actual: error.actual, expected: error.expected }
      : {}),
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-corporate-publication\.ts:\d+:\d+/)?.[0]
        : undefined,
  });
  process.exitCode = 1;
});
