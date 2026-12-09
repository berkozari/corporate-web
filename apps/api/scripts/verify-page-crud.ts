import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { pageListResponseSchema, pageDetailResponseSchema } from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";
let passed = 0;
function check(label: string): void {
  passed++;
  console.log(`[PAGE_CRUD] PASS: ${label}`);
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
  const prefix = `page-smoke-${randomUUID()}`;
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
    const second = await user("ADMIN");
    const app = createApp();
    const endpoint = "/api/v1/admin/pages";
    const get = (suffix = "", header = admin.header) =>
      request(app)
        .get(endpoint + suffix)
        .set("Authorization", header);
    const post = (body: object, header = admin.header) =>
      request(app).post(endpoint).set("Authorization", header).send(body);
    const patch = (id: string, body: object, header = admin.header) =>
      request(app).patch(`${endpoint}/${id}`).set("Authorization", header).send(body);
    const remove = (id: string, header = admin.header) =>
      request(app).delete(`${endpoint}/${id}`).set("Authorization", header);
    const draft = { title: `${prefix} A`, slug: `${prefix}-a`, body: "Plain text" };
    assert.equal((await request(app).get(endpoint)).status, 401);
    assert.equal((await request(app).post(endpoint).send(draft)).status, 401);
    for (const actor of [editor, author]) {
      assert.equal((await get("", actor.header)).status, 403);
      assert.equal((await get(`/${randomUUID()}`, actor.header)).status, 403);
      assert.equal((await post(draft, actor.header)).status, 403);
      assert.equal((await patch(randomUUID(), { title: "Denied" }, actor.header)).status, 403);
      assert.equal((await remove(randomUUID(), actor.header)).status, 403);
    }
    check("Authentication and all five route permissions");
    const created = await post(draft);
    assert.equal(created.status, 201);
    const a = pageDetailResponseSchema.parse(created.body).data;
    assert.equal(a.status, "DRAFT");
    assert.equal(a.createdById, admin.id);
    assert.equal(a.updatedById, admin.id);
    assert.equal(a.publishedAt, null);
    check("Draft creation and verified actor attribution");
    for (const invalid of [
      { ...draft, status: "PUBLISHED" },
      { ...draft, createdById: second.id },
      { ...draft, slug: "invalid/slug" },
      { ...draft, title: " " },
    ])
      assert.equal((await post(invalid)).status, 400);
    assert.equal((await patch(a.id, {})).status, 400);
    assert.equal((await get().query({ limit: 101 })).status, 400);
    assert.equal((await get("/invalid-id")).status, 400);
    check("Strict request validation and mass assignment protection");
    const race = await Promise.all([
      post({ title: `${prefix} B`, slug: `${prefix}-b` }),
      post({ title: `${prefix} B`, slug: `${prefix}-b` }),
    ]);
    assert.deepEqual(race.map((r) => r.status).sort(), [201, 409]);
    const b = pageDetailResponseSchema.parse(race.find((r) => r.status === 201)?.body).data;
    check("Concurrent duplicate slug conflict");
    const first = await get().query({
      search: prefix,
      status: "DRAFT",
      sortBy: "slug",
      sortOrder: "asc",
      limit: 1,
    });
    assert.equal(first.status, 200);
    const list = pageListResponseSchema.parse(first.body);
    assert.equal(list.meta.pagination.total, 2);
    assert.equal(list.data[0]?.id, a.id);
    assert.ok(!Object.hasOwn(list.data[0] ?? {}, "body"));
    assert.match(String(first.headers["cache-control"]), /no-store/);
    const next = pageListResponseSchema.parse(
      (await get().query({ search: prefix, sortBy: "slug", sortOrder: "asc", limit: 1, page: 2 }))
        .body,
    );
    assert.equal(next.data[0]?.id, b.id);
    check("Stable pagination, filtering, summary allowlist and no-store");
    const detail = pageDetailResponseSchema.parse((await get(`/${a.id}`)).body).data;
    assert.equal(detail.body, draft.body);
    const updated = await patch(a.id, { title: `${prefix} updated` }, second.header);
    assert.equal(updated.status, 200);
    const u = pageDetailResponseSchema.parse(updated.body).data;
    assert.equal(u.createdById, admin.id);
    assert.equal(u.updatedById, second.id);
    assert.equal(u.body, draft.body);
    assert.equal((await patch(a.id, { slug: b.slug })).status, 409);
    check("Detail and partial update preserve creator and map conflicts");
    await prisma.page.update({
      where: { id: a.id },
      data: { status: "PUBLISHED", publishedAt: new Date() },
    });
    assert.equal((await patch(a.id, { title: "Blocked" })).status, 409);
    assert.equal((await remove(a.id)).status, 409);
    check("Published page mutation protection");
    const deleted = await remove(b.id);
    assert.equal(deleted.status, 204);
    assert.equal(deleted.text, "");
    assert.equal((await get(`/${b.id}`)).status, 404);
    assert.equal((await remove(b.id)).status, 404);
    assert.equal((await patch(b.id, { title: "Missing" })).status, 404);
    check("Draft deletion and missing record handling");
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
  console.log(`[PAGE_CRUD] ${passed}/8 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[PAGE_CRUD] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
  });
  process.exitCode = 1;
});
