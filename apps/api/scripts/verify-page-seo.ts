import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { pageDetailResponseSchema } from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";
import { PagePublicationService } from "../src/modules/pages/page-publication.service.js";
import { PrismaPagePublicationRepository } from "../src/modules/pages/page-publication.repository.js";
let passed = 0;
function check(label: string): void {
  passed++;
  console.log(`[PAGE_SEO] PASS: ${label}`);
}
async function main(): Promise<void> {
  assert.ok(
    process.env.PAGE_SMOKE_CSRF_KEY && env.AUTH_CSRF_SECRET === process.env.PAGE_SMOKE_CSRF_KEY,
    "Run through the isolated HTTP smoke command",
  );
  const db = new URL(env.DATABASE_URL);
  assert.ok(
    env.NODE_ENV !== "production" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(db.hostname) &&
      db.port === "5435" &&
      ["/corporate_web", "/corporate_web_test"].includes(db.pathname),
    "Local database required",
  );
  const redis = new URL(env.REDIS_URL);
  assert.ok(
    ["localhost", "127.0.0.1", "[::1]"].includes(redis.hostname) && redis.port === "6382",
    "Local Redis required",
  );
  const users: string[] = [];
  const prefix = `seo-smoke-${randomUUID()}`;
  try {
    await connectDatabase();
    const passwordHash = await hashPassword(randomUUID());
    async function user(role: "ADMIN" | "EDITOR" | "AUTHOR") {
      const u = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          displayName: "Page smoke",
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
    const admin = await user("ADMIN");
    const editor = await user("EDITOR");
    const author = await user("AUTHOR");
    const editorAdmin = await user("ADMIN");
    const app = createApp();
    const endpoint = "/api/v1/admin/pages";
    const publication = new PagePublicationService(new PrismaPagePublicationRepository(prisma));
    const create = async (suffix: string) => {
      const response = await request(app)
        .post(endpoint)
        .set("Authorization", admin.header)
        .send({ title: prefix, slug: `${prefix}-${suffix}`, body: "Plain text" });
      assert.equal(response.status, 201);

      const fixture = pageDetailResponseSchema.parse(response.body).data;

      await prisma.pageTranslation.create({
        data: {
          pageId: fixture.id,
          locale: "tr",
          title: "Türkçe test sayfası",
          slug: fixture.slug,
          body: "Türkçe test içeriği.",
        },
      });

      return fixture;
    };
    const patch = (id: string, body: object, header = editorAdmin.header) =>
      request(app).patch(`${endpoint}/${id}/seo`).set("Authorization", header).send(body);
    const action = (id: string, verb: "publish" | "unpublish") =>
      request(app).post(`${endpoint}/${id}/${verb}`).set("Authorization", admin.header);
    const page = await create("one");
    assert.equal(
      (await request(app).patch(`${endpoint}/${page.id}/seo`).send({ seoTitle: "Blocked" })).status,
      401,
    );
    for (const actor of [editor, author])
      assert.equal((await patch(page.id, { seoTitle: "Blocked" }, actor.header)).status, 403);
    check("Authentication and update permission");
    assert.equal((await patch("bad", { seoTitle: null })).status, 400);
    assert.equal((await patch(randomUUID(), { seoTitle: null })).status, 404);
    for (const input of [
      {},
      { status: "PUBLISHED" },
      { updatedById: admin.id },
      { seoTitle: " " },
      { seoDescription: "a".repeat(501) },
    ])
      assert.equal((await patch(page.id, input)).status, 400);
    assert.equal(
      (
        await request(app)
          .patch(`${endpoint}/${page.id}`)
          .set("Authorization", admin.header)
          .send({ seoTitle: "Bypass" })
      ).status,
      400,
    );
    check("Strict validation and missing records");
    const edited = await patch(page.id, { seoTitle: "  Custom  ", seoDescription: "Description" });
    assert.equal(edited.status, 200);
    assert.match(String(edited.headers["cache-control"]), /no-store/);
    const detail = pageDetailResponseSchema.parse(edited.body).data;
    assert.equal(detail.seoTitle, "Custom");
    assert.equal(detail.seoDescription, "Description");
    assert.equal(detail.createdById, admin.id);
    assert.equal(detail.updatedById, editorAdmin.id);
    assert.equal(detail.body, "Plain text");
    assert.equal(detail.status, "DRAFT");
    const partial = await patch(page.id, { seoDescription: null });
    assert.equal(partial.status, 200);
    const cleared = pageDetailResponseSchema.parse(partial.body).data;
    assert.equal(cleared.seoTitle, "Custom");
    assert.equal(cleared.seoDescription, null);
    check("Normalized metadata, partial patch and actor attribution");
    await assert.rejects(publication.getPublishedSeoBySlug(page.slug), { statusCode: 404 });
    assert.equal((await action(page.id, "publish")).status, 200);
    assert.deepEqual(await publication.getPublishedSeoBySlug(page.slug), {
      title: "Custom",
      description: "Plain text",
    });
    assert.equal((await patch(page.id, { seoTitle: "Blocked" })).status, 409);
    assert.deepEqual(await publication.getPublishedSeoBySlug(page.slug), {
      title: "Custom",
      description: "Plain text",
    });
    check("Published metadata and draft-only write protection");
    assert.equal((await action(page.id, "unpublish")).status, 200);
    await assert.rejects(publication.getPublishedSeoBySlug(page.slug), { statusCode: 404 });
    assert.equal((await patch(page.id, { seoTitle: null })).status, 200);
    assert.equal(
      (
        await request(app)
          .patch(`${endpoint}/${page.id}`)
          .set("Authorization", admin.header)
          .send({ title: "New title", body: "New content" })
      ).status,
      200,
    );
    assert.equal((await action(page.id, "publish")).status, 200);
    assert.deepEqual(await publication.getPublishedSeoBySlug(page.slug), {
      title: "New title",
      description: "New content",
    });
    const persisted = await prisma.page.findUniqueOrThrow({ where: { id: page.id } });
    assert.equal(persisted.seoTitle, null);
    assert.equal(persisted.seoDescription, null);
    check("Dynamic fallback after unpublish, edit and republish");
    const contested = await create("race");
    const [publishRace, editRace] = await Promise.all([
      action(contested.id, "publish"),
      patch(contested.id, { seoTitle: "Race title" }),
    ]);
    assert.equal(publishRace.status, 200);
    assert.ok([200, 409].includes(editRace.status));
    const visible = await publication.getPublishedSeoBySlug(contested.slug);
    assert.equal(visible.title, editRace.status === 200 ? "Race title" : contested.title);
    check("Concurrent publish and SEO patch preserve state");
  } finally {
    try {
      await prisma.page.deleteMany({
        where: { slug: { startsWith: prefix }, createdById: { in: users } },
      });
      await prisma.user.deleteMany({ where: { id: { in: users } } });
    } finally {
      await disconnectDatabase();
    }
  }
  assert.equal(passed, 6);
  console.log(`[PAGE_SEO] ${passed}/6 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[PAGE_SEO] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
  });
  if (error instanceof assert.AssertionError) {
    const location = error.stack?.match(/verify-page-seo\.ts:\d+:\d+/)?.[0];

    const safe = (value: unknown) =>
      typeof value === "number" || typeof value === "boolean" || value === null
        ? value
        : typeof value;

    console.error("[PAGE_SEO_ASSERTION]", {
      location,
      operator: error.operator,
      actual: safe(error.actual),
      expected: safe(error.expected),
    });
  }
  process.exitCode = 1;
});
