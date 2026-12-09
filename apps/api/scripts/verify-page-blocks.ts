import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import {
  createDefaultPageBlock,
  pageBlockResponseSchema,
  pageBlockListResponseSchema,
} from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";
let passed = 0;
function check(label: string) {
  passed++;
  console.log(`[PAGE_BLOCK_HTTP] PASS: ${label}`);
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
  const users: string[] = [];
  const prefix = `block-http-${randomUUID()}`;
  try {
    await connectDatabase();
    const passwordHash = await hashPassword(randomUUID());
    async function user(role: "ADMIN" | "EDITOR" | "AUTHOR") {
      const u = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          displayName: "Block HTTP smoke",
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
    const page = await prisma.page.create({
      data: {
        title: prefix,
        slug: `${prefix}-a`,
        body: "",
        createdById: admin.id,
        updatedById: admin.id,
      },
    });
    const other = await prisma.page.create({
      data: {
        title: prefix,
        slug: `${prefix}-b`,
        body: "",
        createdById: admin.id,
        updatedById: admin.id,
      },
    });
    const app = createApp();
    const base = `/api/v1/admin/pages/${page.id}/blocks`;
    const content = createDefaultPageBlock("SPACER");
    const missing = randomUUID();
    const get = (path = base, header = admin.header) =>
      request(app).get(path).set("Authorization", header);
    const post = (body: object, header = admin.header) =>
      request(app).post(base).set("Authorization", header).send(body);
    const patch = (id: string, body: object, header = admin.header) =>
      request(app).patch(`${base}/${id}`).set("Authorization", header).send(body);
    const remove = (id: string, header = admin.header) =>
      request(app).delete(`${base}/${id}`).set("Authorization", header);
    const order = (expectedBlockIds: string[], blockIds: string[], header = admin.header) =>
      request(app)
        .put(`${base}/order`)
        .set("Authorization", header)
        .send({ expectedBlockIds, blockIds });
    for (const actor of [editor, author]) {
      const h = actor.header;
      assert.equal((await get(base, h)).status, 403);
      assert.equal((await get(`${base}/${missing}`, h)).status, 403);
      assert.equal((await post(content, h)).status, 403);
      assert.equal((await patch(missing, { isEnabled: false }, h)).status, 403);
      assert.equal((await remove(missing, h)).status, 403);
      assert.equal((await order([], [], h)).status, 403);
    }
    assert.equal((await request(app).get(base)).status, 401);
    check("Authentication and six route permissions");
    const empty = await get();
    assert.equal(empty.status, 200);
    assert.match(String(empty.headers["cache-control"]), /no-store/);
    assert.deepEqual(pageBlockListResponseSchema.parse(empty.body).data, []);
    assert.equal((await get(`/api/v1/admin/pages/${missing}/blocks`)).status, 404);
    assert.equal((await post({ ...content, position: 1 })).status, 400);
    assert.equal((await patch(missing, {})).status, 400);
    check("Empty list, missing parent and strict validation");
    async function append(body: object) {
      const r = await post(body);
      assert.equal(r.status, 201);
      return pageBlockResponseSchema.parse(r.body).data;
    }
    const a = await append(content);
    const b = await append(createDefaultPageBlock("HERO"));
    const c = await append(createDefaultPageBlock("IMAGE"));
    assert.deepEqual([a.position, b.position, c.position], [0, 1, 2]);
    assert.equal((await get(`${base}/${a.id}`)).status, 200);
    assert.equal((await get(`/api/v1/admin/pages/${other.id}/blocks/${a.id}`)).status, 404);
    const updated = await patch(a.id, { isEnabled: false });
    assert.equal(updated.status, 200);
    assert.equal(pageBlockResponseSchema.parse(updated.body).data.isEnabled, false);
    assert.equal((await patch(a.id, { content: createDefaultPageBlock("HERO") })).status, 409);
    check("Append, detail, scoped IDs and visibility update");
    const media = {
      type: "IMAGE",
      schemaVersion: 1,
      data: { mediaId: randomUUID(), altText: "", caption: "" },
    };
    assert.equal((await post(media)).status, 404);
    assert.equal((await patch(c.id, { content: media })).status, 404);
    check("Missing media IDs rejected");
    const original = [a.id, b.id, c.id];
    const reverse = [c.id, b.id, a.id];
    const reordered = await order(original, reverse);
    assert.equal(reordered.status, 200);
    assert.deepEqual(
      pageBlockListResponseSchema.parse(reordered.body).data.map((row) => [row.id, row.position]),
      reverse.map((id, i) => [id, i]),
    );
    assert.equal((await order(original, [b.id, a.id, c.id])).status, 409);
    assert.equal((await order(reverse, [a.id, a.id, c.id])).status, 400);
    assert.equal((await order([a.id, b.id, missing], [missing, b.id, a.id])).status, 409);
    check("Atomic reorder, stale snapshot and invalid permutations");
    const race = await Promise.all([order(reverse, original), order(reverse, [b.id, c.id, a.id])]);
    assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
    check("Concurrent reorder has one winner");
    await prisma.page.update({
      where: { id: page.id },
      data: { status: "PUBLISHED", publishedAt: new Date() },
    });
    assert.equal((await post(content)).status, 409);
    assert.equal((await patch(a.id, { isEnabled: true })).status, 409);
    assert.equal((await remove(a.id)).status, 409);
    assert.equal((await order(original, reverse)).status, 409);
    assert.equal((await get()).status, 200);
    check("Published page read-only protection");
    await prisma.page.update({
      where: { id: page.id },
      data: { status: "DRAFT", publishedAt: null },
    });
    assert.equal((await remove(b.id)).status, 204);
    assert.equal((await get(`${base}/${b.id}`)).status, 404);
    assert.deepEqual(
      pageBlockListResponseSchema.parse((await get()).body).data.map((row) => row.position),
      [0, 1],
    );
    check("Delete and position compaction");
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
  console.log(`[PAGE_BLOCK_HTTP] ${passed}/8 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[PAGE_BLOCK_HTTP] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-blocks\.ts:\d+:\d+/)?.[0]
        : undefined,
    ...(error instanceof assert.AssertionError &&
    typeof error.actual === "number" &&
    typeof error.expected === "number"
      ? { actual: error.actual, expected: error.expected }
      : {}),
  });
  process.exitCode = 1;
});
