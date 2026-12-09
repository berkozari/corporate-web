import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import {
  pageSlugAvailabilityResponseSchema,
  pageDetailResponseSchema,
} from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";
let passed = 0;
function check(label: string): void {
  passed++;
  console.log(`[PAGE_SLUG] PASS: ${label}`);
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
  const prefix = `slug-smoke-${randomUUID()}`;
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
    const app = createApp();
    const endpoint = "/api/v1/admin/pages";
    const availability = (query: Record<string, string | undefined>, header = admin.header) =>
      request(app)
        .get(endpoint + "/slug-availability")
        .set("Authorization", header)
        .query(query);
    const post = (slug: string) =>
      request(app).post(endpoint).set("Authorization", admin.header).send({ title: prefix, slug });
    const patch = (id: string, body: object) =>
      request(app).patch(`${endpoint}/${id}`).set("Authorization", admin.header).send(body);
    assert.equal(
      (
        await request(app)
          .get(endpoint + "/slug-availability")
          .query({ slug: prefix })
      ).status,
      401,
    );
    for (const actor of [editor, author])
      assert.equal((await availability({ slug: prefix }, actor.header)).status, 403);
    check("Authentication and permissions");
    for (const query of [
      {},
      { slug: prefix, title: prefix },
      { slug: "Invalid" },
      { slug: prefix, excludePageId: "bad" },
    ])
      assert.equal((await availability(query)).status, 400);
    check("Strict query validation and route ordering");
    const fresh = await availability({ title: `Şirket ${prefix}` });
    assert.equal(fresh.status, 200);
    assert.match(String(fresh.headers["cache-control"]), /no-store/);
    assert.deepEqual(pageSlugAvailabilityResponseSchema.parse(fresh.body).data, {
      slug: `sirket-${prefix}`,
      available: true,
      reason: "AVAILABLE",
      suggestion: `sirket-${prefix}`,
    });
    check("Title normalization and no-store");
    const reserved = pageSlugAvailabilityResponseSchema.parse(
      (await availability({ slug: "admin" })).body,
    ).data;
    assert.equal(reserved.available, false);
    assert.equal(reserved.reason, "RESERVED");
    assert.equal((await post("admin")).status, 400);
    check("Reserved slug protection");
    const first = await post(prefix);
    assert.equal(first.status, 201);
    const a = pageDetailResponseSchema.parse(first.body).data;
    assert.equal((await post(`${prefix}-2`)).status, 201);
    const taken = pageSlugAvailabilityResponseSchema.parse(
      (await availability({ slug: prefix })).body,
    ).data;
    assert.deepEqual(taken, {
      slug: prefix,
      available: false,
      reason: "TAKEN",
      suggestion: `${prefix}-3`,
    });
    check("First available suffix");
    const own = pageSlugAvailabilityResponseSchema.parse(
      (await availability({ slug: prefix, excludePageId: a.id })).body,
    ).data;
    assert.equal(own.available, true);
    const wrong = pageSlugAvailabilityResponseSchema.parse(
      (await availability({ slug: prefix, excludePageId: randomUUID() })).body,
    ).data;
    assert.equal(wrong.available, false);
    assert.equal((await patch(a.id, { slug: "admin" })).status, 400);
    const renamed = await patch(a.id, { title: `${prefix} renamed` });
    assert.equal(renamed.status, 200);
    assert.equal(pageDetailResponseSchema.parse(renamed.body).data.slug, prefix);
    check("Edit exclusion, reserved update and stable slug");
    const race = await Promise.all([post(`${prefix}-race`), post(`${prefix}-race`)]);
    assert.deepEqual(race.map((r) => r.status).sort(), [201, 409]);
    check("Unique constraint still resolves concurrent writes");
  } finally {
    try {
      await prisma.page.deleteMany({
        where: {
          OR: [{ slug: { startsWith: prefix } }, { slug: "admin" }],
          createdById: { in: users },
        },
      });
      await prisma.user.deleteMany({ where: { id: { in: users } } });
    } finally {
      await disconnectDatabase();
    }
  }
  assert.equal(passed, 7);
  console.log(`[PAGE_SLUG] ${passed}/7 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[PAGE_SLUG] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
  });
  process.exitCode = 1;
});
