import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { pageDetailResponseSchema, publishedPageSchema } from "@corporate-web/contracts";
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
  console.log(`[PAGE_PUBLICATION] PASS: ${label}`);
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
  const prefix = `publication-smoke-${randomUUID()}`;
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
    const publisher = await user("ADMIN");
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
    const action = (id: string, verb: "publish" | "unpublish", header = publisher.header) =>
      request(app).post(`${endpoint}/${id}/${verb}`).set("Authorization", header);
    const page = await create("one");
    for (const verb of ["publish", "unpublish"] as const) {
      assert.equal((await request(app).post(`${endpoint}/${page.id}/${verb}`)).status, 401);
      for (const actor of [editor, author])
        assert.equal((await action(page.id, verb, actor.header)).status, 403);
    }
    check("Authentication and publication permission");
    assert.equal((await action("invalid", "publish")).status, 400);
    assert.equal((await action(randomUUID(), "publish")).status, 404);
    assert.equal((await action(randomUUID(), "unpublish")).status, 404);
    for (const body of [{ status: "PUBLISHED" }, { publishedAt: null }, { updatedById: admin.id }])
      assert.equal((await action(page.id, "publish").send(body)).status, 400);
    check("Strict validation and missing pages");
    await assert.rejects(publication.getPublishedBySlug(page.slug), { statusCode: 404 });
    await assert.rejects(publication.getPublishedBySlug("admin"), { statusCode: 404 });
    assert.equal((await action(page.id, "unpublish")).status, 409);
    check("Draft isolation and invalid transition");
    const result = await action(page.id, "publish");
    assert.equal(result.status, 200);
    assert.match(String(result.headers["cache-control"]), /no-store/);
    const published = pageDetailResponseSchema.parse(result.body).data;
    assert.equal(published.status, "PUBLISHED");
    assert.ok(published.publishedAt);
    assert.equal(published.createdById, admin.id);
    assert.equal(published.updatedById, publisher.id);
    const projection = publishedPageSchema.parse(await publication.getPublishedBySlug(page.slug));
    assert.equal(projection.body, "Plain text");
    assert.equal(projection.publishedAt, published.publishedAt);
    check("Publish sets server timestamp and public projection");
    assert.equal((await action(page.id, "publish")).status, 409);
    assert.equal(
      (
        await request(app)
          .patch(`${endpoint}/${page.id}`)
          .set("Authorization", admin.header)
          .send({ title: "Blocked" })
      ).status,
      409,
    );
    assert.equal(
      (await request(app).delete(`${endpoint}/${page.id}`).set("Authorization", admin.header))
        .status,
      409,
    );
    const unchanged = pageDetailResponseSchema.parse(
      (await request(app).get(`${endpoint}/${page.id}`).set("Authorization", admin.header)).body,
    ).data;
    assert.equal(unchanged.publishedAt, published.publishedAt);
    check("Duplicate publish and published write protection");
    const unpublished = await action(page.id, "unpublish");
    assert.equal(unpublished.status, 200);
    const draft = pageDetailResponseSchema.parse(unpublished.body).data;
    assert.equal(draft.status, "DRAFT");
    assert.equal(draft.publishedAt, null);
    await assert.rejects(publication.getPublishedBySlug(page.slug), { statusCode: 404 });
    assert.equal((await action(page.id, "unpublish")).status, 409);
    assert.equal(
      (
        await request(app)
          .patch(`${endpoint}/${page.id}`)
          .set("Authorization", admin.header)
          .send({ title: "Updated" })
      ).status,
      200,
    );
    assert.equal((await action(page.id, "publish")).status, 200);
    assert.equal((await publication.getPublishedBySlug(page.slug)).title, "Updated");
    check("Unpublish hides immediately and permits edit then republish");
    const concurrent = await create("race");
    const race = await Promise.all([
      action(concurrent.id, "publish"),
      action(concurrent.id, "publish"),
    ]);
    assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
    const reverse = await Promise.all([
      action(concurrent.id, "unpublish"),
      action(concurrent.id, "unpublish"),
    ]);
    assert.deepEqual(reverse.map((r) => r.status).sort(), [200, 409]);
    check("Concurrent identical transitions have one winner");
    const contested = await create("delete-race");
    const [publishRace, deleteRace] = await Promise.all([
      action(contested.id, "publish"),
      request(app).delete(`${endpoint}/${contested.id}`).set("Authorization", admin.header),
    ]);
    assert.ok(
      (publishRace.status === 200 && deleteRace.status === 409) ||
        (publishRace.status === 404 && deleteRace.status === 204),
    );
    check("Concurrent publish and delete preserve state");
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
  assert.equal(passed, 8);
  console.log(`[PAGE_PUBLICATION] ${passed}/8 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[PAGE_PUBLICATION] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
  });
  process.exitCode = 1;
});
