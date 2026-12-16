import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import {
  contactManagementListResponseSchema,
  contactManagementDetailResponseSchema,
  contactManagementNoteResponseSchema,
  contactManagementNotesResponseSchema,
  contactManagementEventsResponseSchema,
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
  console.log(`[CONTACT_MANAGEMENT] PASS: ${label}`);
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
  const submissions: string[] = [];
  try {
    await connectDatabase();
    const passwordHash = await hashPassword(randomUUID());
    async function user(role: "ADMIN" | "EDITOR" | "AUTHOR") {
      const u = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          displayName: "Contact smoke",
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
    async function submission(locale: "en" | "tr") {
      const row = await prisma.contactSubmission.create({
        data: {
          fullName: "Synthetic fixture",
          email: `${randomUUID()}@example.invalid`,
          subject: "Fixture subject",
          message: "Fixture message",
          locale,
          privacyNoticeVersion: "contact-smoke-v1",
        },
      });
      submissions.push(row.id);
      return row;
    }
    const admin = await user("ADMIN");
    const editor = await user("EDITOR");
    const author = await user("AUTHOR");
    const a = await submission("tr");
    const b = await submission("en");
    const c = await submission("en");
    const app = createApp();
    const base = "/api/v1/admin/contact-submissions";
    const path = `${base}/${a.id}`;
    const get = (url: string, token = admin.header) =>
      request(app).get(url).set("Authorization", token);
    const patch = (url: string, data: object, token = admin.header) =>
      request(app).patch(url).set("Authorization", token).send(data);
    const post = (url: string, data: object, token = admin.header) =>
      request(app).post(url).set("Authorization", token).send(data);
    for (const url of [base, path, `${path}/notes`, `${path}/events`]) {
      assert.equal((await request(app).get(url)).status, 401);
      for (const actor of [editor, author])
        assert.equal((await get(url, actor.header)).status, 403);
    }
    for (const actor of [editor, author]) {
      assert.equal(
        (await patch(`${path}/status`, { status: "IN_PROGRESS", expectedVersion: 0 }, actor.header))
          .status,
        403,
      );
      assert.equal((await post(`${path}/notes`, { body: "Forbidden" }, actor.header)).status, 403);
    }
    assert.equal(
      (
        await request(app)
          .patch(`${path}/status`)
          .send({ status: "IN_PROGRESS", expectedVersion: 0 })
      ).status,
      401,
    );
    assert.equal(
      (await request(app).post(`${path}/notes`).send({ body: "Forbidden" })).status,
      401,
    );
    check("Authentication and ADMIN-only reads and writes");
    const where = { status: "NEW" as const, locale: "tr" };
    const expected = await prisma.contactSubmission.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: 2,
      select: { id: true },
    });
    const first = await get(`${base}?status=NEW&locale=tr&limit=1`);
    assert.equal(first.status, 200);
    assert.equal(first.headers["cache-control"], "private, no-store");
    const result = contactManagementListResponseSchema.parse(first.body);
    assert.equal(result.meta.pagination.total, await prisma.contactSubmission.count({ where }));
    assert.equal(result.data[0]?.id, expected[0]?.id);
    assert.equal(Object.hasOwn(result.data[0] ?? {}, "message"), false);
    const second = contactManagementListResponseSchema.parse(
      (await get(`${base}?status=NEW&locale=tr&limit=1&page=2`)).body,
    );
    assert.equal(second.data[0]?.id, expected[1]?.id);
    assert.equal((await get(`${base}?limit=51`)).status, 400);
    assert.equal((await get(`${base}?email=x`)).status, 400);
    check("Filtered pagination, deterministic ordering and minimized list response");
    const detail = await get(path);
    assert.equal(detail.status, 200);
    assert.equal(contactManagementDetailResponseSchema.parse(detail.body).data.email, a.email);
    assert.equal(detail.headers["cache-control"], "private, no-store");
    const absent = `${base}/${randomUUID()}`;
    for (const url of [absent, `${absent}/notes`, `${absent}/events`])
      assert.equal((await get(url)).status, 404);
    assert.equal((await get(`${base}/invalid`)).status, 400);
    assert.equal((await request(app).get(`/api/v1/public/contact/${a.id}`)).status, 404);
    check("Private detail and missing resource handling");
    assert.equal(
      (await patch(`${path}/status`, { status: "RESOLVED", expectedVersion: 0 })).status,
      409,
    );
    assert.equal(
      (
        await patch(`${path}/status`, {
          status: "IN_PROGRESS",
          expectedVersion: 0,
          actorId: editor.id,
        })
      ).status,
      400,
    );
    const changed = await patch(`${path}/status`, { status: "IN_PROGRESS", expectedVersion: 0 });
    assert.equal(changed.status, 200);
    assert.equal(contactManagementDetailResponseSchema.parse(changed.body).data.version, 1);
    assert.equal(
      (await patch(`${path}/status`, { status: "RESOLVED", expectedVersion: 0 })).status,
      409,
    );
    assert.equal(
      (await patch(`${path}/status`, { status: "RESOLVED", expectedVersion: 1 })).status,
      200,
    );
    const events = contactManagementEventsResponseSchema.parse((await get(`${path}/events`)).body);
    assert.deepEqual(
      events.data.map((event) => [event.version, event.fromStatus, event.toStatus, event.actorId]),
      [
        [2, "IN_PROGRESS", "RESOLVED", admin.id],
        [1, "NEW", "IN_PROGRESS", admin.id],
      ],
    );
    check("State transitions, stale version rejection and actor-bound history");
    const bPath = `${base}/${b.id}`;
    const parallel = await Promise.all([
      patch(`${bPath}/status`, { status: "SPAM", expectedVersion: 0 }),
      patch(`${bPath}/status`, { status: "IN_PROGRESS", expectedVersion: 0 }),
    ]);
    assert.deepEqual(parallel.map((r) => r.status).sort(), [200, 409]);
    assert.equal(await prisma.contactSubmissionEvent.count({ where: { submissionId: b.id } }), 1);
    assert.equal(
      (await prisma.contactSubmission.findUniqueOrThrow({ where: { id: b.id } })).version,
      1,
    );
    // A synthetic inconsistent event forces a unique violation after the parent UPDATE.
    await prisma.contactSubmissionEvent.create({
      data: {
        submissionId: c.id,
        actorId: admin.id,
        fromStatus: "NEW",
        toStatus: "SPAM",
        version: 1,
      },
    });
    assert.equal(
      (await patch(`${base}/${c.id}/status`, { status: "IN_PROGRESS", expectedVersion: 0 })).status,
      409,
    );
    const rolledBack = await prisma.contactSubmission.findUniqueOrThrow({ where: { id: c.id } });
    assert.equal(rolledBack.version, 0);
    assert.equal(rolledBack.status, "NEW");
    check("Concurrent CAS and rollback on event conflict");
    assert.equal((await post(`${path}/notes`, { body: " ", authorId: editor.id })).status, 400);
    const note = await post(`${path}/notes`, { body: "Private staff note" });
    assert.equal(note.status, 201);
    const created = contactManagementNoteResponseSchema.parse(note.body).data;
    assert.equal(created.authorId, admin.id);
    assert.equal(created.submissionId, a.id);
    assert.equal((await post(`${path}/notes`, { body: "Second note" })).status, 201);
    const notes = contactManagementNotesResponseSchema.parse(
      (await get(`${path}/notes?limit=1`)).body,
    );
    assert.equal(notes.meta.pagination.total, 2);
    assert.equal(notes.data.length, 1);
    assert.equal(
      contactManagementNotesResponseSchema.parse((await get(`${bPath}/notes`)).body).data.length,
      0,
    );
    assert.equal(
      (await prisma.contactSubmission.findUniqueOrThrow({ where: { id: a.id } })).version,
      2,
    );
    assert.equal((await patch(`${path}/notes/${created.id}`, { body: "Rewrite" })).status, 404);
    assert.equal(
      (await request(app).delete(`${path}/notes/${created.id}`).set("Authorization", admin.header))
        .status,
      404,
    );
    check("Append-only notes, pagination and owner isolation");
    assert.equal(
      (await patch(`${path}/status`, { status: "ARCHIVED", expectedVersion: 2 })).status,
      200,
    );
    assert.equal(
      (await patch(`${path}/status`, { status: "IN_PROGRESS", expectedVersion: 3 })).status,
      200,
    );
    assert.equal((await request(app).delete(path).set("Authorization", admin.header)).status, 404);
    assert.equal(await prisma.contactSubmissionEvent.count({ where: { submissionId: a.id } }), 4);
    check("Archive, reopen and no destructive management endpoints");
  } finally {
    try {
      await prisma.contactSubmission.deleteMany({ where: { id: { in: submissions } } });
      await prisma.user.deleteMany({ where: { id: { in: users } } });
    } finally {
      await disconnectDatabase();
    }
  }
  assert.equal(passed, 7);
  console.log(`[CONTACT_MANAGEMENT] ${passed}/7 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[CONTACT_MANAGEMENT] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-contact-management\.ts:\d+:\d+/)?.[0]
        : undefined,
  });
  process.exitCode = 1;
});
