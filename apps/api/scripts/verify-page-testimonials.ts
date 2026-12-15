import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import {
  testimonialDetailResponseSchema,
  testimonialListResponseSchema,
  testimonialTranslationResponseSchema,
  testimonialTranslationListResponseSchema,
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
  console.log(`[TESTIMONIAL_MANAGEMENT] PASS: ${label}`);
}
async function main(): Promise<void> {
  const db = new URL(env.DATABASE_URL);
  const redis = new URL(env.REDIS_URL);
  assert.ok(
    env.NODE_ENV !== "production" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(db.hostname) &&
      db.port === "5435" &&
      ["/corporate_web", "/corporate_web_test"].includes(db.pathname),
    "Local database required",
  );
  assert.ok(
    ["localhost", "127.0.0.1", "[::1]"].includes(redis.hostname) && redis.port === "6382",
    "Local Redis required",
  );
  assert.ok(
    process.env.PAGE_SMOKE_CSRF_KEY && env.AUTH_CSRF_SECRET === process.env.PAGE_SMOKE_CSRF_KEY,
    "Run through the isolated HTTP smoke command",
  );
  const users: string[] = [];
  const records: string[] = [];
  const related: string[] = [];
  const prefix = `testimonial-smoke-${randomUUID()}`;
  try {
    await connectDatabase();
    const passwordHash = await hashPassword(randomUUID());
    async function user(role: "ADMIN" | "EDITOR" | "AUTHOR") {
      const u = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          displayName: "Testimonial HTTP smoke",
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
      return `Bearer ${access.token}`;
    }
    const admin = await user("ADMIN");
    const editor = await user("EDITOR");
    const author = await user("AUTHOR");
    const app = createApp();
    const base = "/api/v1/admin/testimonials";
    const payload = {
      authorName: `${prefix} Alpha`,
      quote: "Keep quote",
      authorRole: "Engineer",
      position: 5,
      isFeatured: true,
    };
    const get = (path = "", header = admin) =>
      request(app)
        .get(base + path)
        .set("Authorization", header);
    const post = (data: object, header = admin) =>
      request(app).post(base).set("Authorization", header).send(data);
    const patch = (path: string, data: object, header = admin) =>
      request(app)
        .patch(base + path)
        .set("Authorization", header)
        .send(data);
    const put = (path: string, data: object, header = admin) =>
      request(app)
        .put(base + path)
        .set("Authorization", header)
        .send(data);
    const remove = (path: string, header = admin) =>
      request(app)
        .delete(base + path)
        .set("Authorization", header);
    assert.equal((await request(app).get(base)).status, 401);
    assert.equal((await request(app).post(base).send(payload)).status, 401);
    for (const actor of [editor, author]) {
      const path = `/${randomUUID()}`;
      assert.equal((await get("", actor)).status, 403);
      assert.equal((await get(path, actor)).status, 403);
      assert.equal((await post(payload, actor)).status, 403);
      assert.equal((await patch(path, { authorName: "Denied" }, actor)).status, 403);
      assert.equal((await remove(path, actor)).status, 403);
      assert.equal((await put(`${path}/translations/tr`, { locale: "tr" }, actor)).status, 403);
    }
    check("Authentication and default-deny permissions");
    async function create(data: object) {
      const response = await post(data);
      assert.equal(response.status, 201);
      const row = testimonialDetailResponseSchema.parse(response.body).data;
      records.push(row.id);
      assert.match(response.headers["cache-control"], /no-store/);
      return row;
    }
    const a = await create(payload);
    const b = await create({ authorName: `${prefix} Beta`, quote: "Another quote", position: 1 });
    assert.equal(a.isVisible, false);
    assert.equal(b.isFeatured, false);
    assert.equal((await get(`/${a.id}`)).status, 200);
    check("Create and editorial defaults");
    const duplicate = await create(payload);
    assert.notEqual(duplicate.id, a.id);
    assert.equal((await remove(`/${duplicate.id}`)).status, 204);
    assert.equal((await post({ ...payload, authorName: " " })).status, 400);
    assert.equal((await post({ authorName: "Ada" })).status, 400);
    assert.equal((await patch(`/${a.id}`, {})).status, 400);
    assert.equal((await patch(`/${a.id}`, { status: "PUBLISHED" })).status, 400);
    assert.equal((await get("/invalid")).status, 400);
    check("Strict validation and non-unique labels");
    const updated = await patch(`/${a.id}`, { authorName: `${prefix} Updated`, isVisible: true });
    assert.equal(updated.status, 200);
    const row = testimonialDetailResponseSchema.parse(updated.body).data;
    assert.equal(row.quote, payload.quote);
    assert.equal(row.position, 5);
    assert.equal(row.isFeatured, true);
    check("PATCH preserves omitted fields");
    const first = testimonialListResponseSchema.parse(
      (await get(`?search=${prefix}&limit=1&page=1`)).body,
    );
    assert.equal(first.meta.pagination.total, 2);
    assert.equal(first.data[0]?.id, b.id);
    assert.ok(first.data.every((item) => !("quote" in item)));
    const second = testimonialListResponseSchema.parse(
      (await get(`?search=${prefix}&limit=1&page=2`)).body,
    );
    assert.equal(second.data[0]?.id, a.id);
    const visible = testimonialListResponseSchema.parse(
      (await get(`?search=${prefix}&isVisible=true&isFeatured=true`)).body,
    );
    assert.deepEqual(
      visible.data.map((item) => item.id),
      [a.id],
    );
    assert.equal((await get("?limit=101")).status, 400);
    check("Pagination, search, filtering and ordering");
    const path = `/${a.id}/translations/tr`;
    const tr = { locale: "tr", authorRole: `${prefix} Türkçe`, quote: "Türkçe yorum" };
    assert.equal((await get(path)).status, 404);
    const translated = await put(path, tr);
    assert.equal(translated.status, 200);
    assert.equal(
      testimonialTranslationResponseSchema.parse(translated.body).data.authorRole,
      tr.authorRole,
    );
    assert.equal((await put(path, { ...tr, isVisible: true })).status, 400);
    assert.equal((await put(`/${a.id}/translations/en`, tr)).status, 400);
    assert.equal((await put(path, { ...tr, locale: "en" })).status, 400);
    assert.equal((await put(path, { ...tr, authorRole: `${prefix} Türkçe güncel` })).status, 200);
    assert.equal(
      testimonialTranslationListResponseSchema.parse((await get(`/${a.id}/translations`)).body).data
        .length,
      1,
    );
    assert.equal(
      testimonialListResponseSchema.parse(
        (await get(`?search=${encodeURIComponent(`${prefix} Türkçe`)}`)).body,
      ).data[0]?.id,
      a.id,
    );
    assert.equal((await remove(path)).status, 204);
    assert.equal((await get(path)).status, 404);
    assert.equal((await put(path, tr)).status, 200);
    check("Turkish translation lifecycle and search");
    const client = await prisma.client.create({ data: { name: `${prefix} Client` } });
    related.push(client.id);
    assert.equal((await post({ ...payload, clientId: randomUUID() })).status, 409);
    assert.equal((await patch(`/${a.id}`, { clientId: randomUUID() })).status, 409);
    assert.equal((await patch(`/${a.id}`, { clientId: client.id })).status, 200);
    assert.deepEqual(
      testimonialListResponseSchema
        .parse((await get(`?clientId=${client.id}`)).body)
        .data.map((item) => item.id),
      [a.id],
    );
    assert.equal((await put(path, { ...tr, authorName: "Other" })).status, 400);
    assert.equal((await patch(`/${a.id}`, { clientId: null })).status, 200);
    assert.equal(
      testimonialDetailResponseSchema.parse((await get(`/${a.id}`)).body).data.clientId,
      null,
    );
    check("Client relation validation, filtering and detach");
    assert.equal((await request(app).get("/api/v1/public/testimonials")).status, 404);
    assert.equal((await get(`/${a.id}/media`)).status, 404);
    assert.equal((await remove(`/${a.id}`)).status, 204);
    assert.equal(await prisma.testimonialTranslation.count({ where: { testimonialId: a.id } }), 0);

    assert.equal((await get(`/${a.id}`)).status, 404);
    assert.equal((await patch(`/${a.id}`, { authorName: "Missing" })).status, 404);
    assert.equal((await remove(`/${a.id}`)).status, 404);
    check("Delete cascade and no public endpoint");
  } finally {
    try {
      const rows = await prisma.testimonial.findMany({
        where: { OR: [{ id: { in: records } }, { authorName: { startsWith: prefix } }] },
        select: { id: true },
      });
      await prisma.$transaction(async (tx) => {
        await tx.testimonial.deleteMany({ where: { id: { in: rows.map((row) => row.id) } } });
        await tx.client.deleteMany({ where: { id: { in: related } } });

        await tx.user.deleteMany({ where: { id: { in: users } } });
      });
    } finally {
      await disconnectDatabase();
    }
  }
  assert.equal(passed, 8);
  console.log(`[TESTIMONIAL_MANAGEMENT] ${passed}/8 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[TESTIMONIAL_MANAGEMENT] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-testimonials\.ts:\d+:\d+/)?.[0]
        : undefined,
  });
  process.exitCode = 1;
});
