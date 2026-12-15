import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import {
  corporateEditorialBatchResponseSchema,
  corporateEditorialKinds,
  type CorporateEditorialState,
  type CorporateEditorialKind,
} from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";
let passed = 0;
function check(label: string) {
  console.log(`[EDITORIAL_BATCH] PASS ${++passed}: ${label}`);
}
const initial = { position: 10, isVisible: false, isFeatured: true };
const next = { position: 0, isVisible: true, isFeatured: false };
const later = { position: 25, isVisible: false, isFeatured: false };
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
    "Use isolated smoke runner",
  );
  const ids = Object.fromEntries(
    corporateEditorialKinds.map((kind) => [kind, [randomUUID(), randomUUID()] as [string, string]]),
  ) as Record<CorporateEditorialKind, [string, string]>;
  const users: string[] = [];
  try {
    await connectDatabase();
    const passwordHash = await hashPassword(randomUUID());
    async function user(role: "ADMIN" | "EDITOR" | "AUTHOR") {
      const u = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          displayName: "Editorial batch smoke",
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
    const admin = await user("ADMIN"),
      editor = await user("EDITOR"),
      author = await user("AUTHOR");
    const app = createApp();
    const fixturePrefix = `batch-${randomUUID()}`;
    for (const index of [0, 1] as const) {
      const label = `${fixturePrefix}-${index}`;
      await prisma.service.create({
        data: { id: ids.services[index], title: label, slug: label, ...initial },
      });
      await prisma.client.create({ data: { id: ids.clients[index], name: label, ...initial } });
      await prisma.project.create({
        data: {
          id: ids.projects[index],
          title: label,
          slug: label,
          clientId: ids.clients[index],
          ...initial,
        },
      });
      await prisma.caseStudy.create({
        data: {
          id: ids["case-studies"][index],
          title: label,
          slug: label,
          projectId: ids.projects[index],
          ...initial,
        },
      });
      await prisma.teamMember.create({
        data: { id: ids["team-members"][index], name: label, role: "Engineer", ...initial },
      });
      await prisma.faq.create({
        data: { id: ids.faqs[index], question: label, answer: "Fixture answer", ...initial },
      });
      await prisma.testimonial.create({
        data: {
          id: ids.testimonials[index],
          authorName: label,
          quote: "Fixture quote",
          clientId: ids.clients[index],
          ...initial,
        },
      });
    }
    const path = (kind: CorporateEditorialKind) => `/api/v1/admin/${kind}/editorial-batch`;
    const patch = (kind: CorporateEditorialKind, items: unknown[], auth = admin) =>
      request(app).patch(path(kind)).set("Authorization", auth).send({ items });
    const item = (
      id: string,
      expected: CorporateEditorialState = initial,
      desired: CorporateEditorialState = next,
    ) => ({ id, expected, next: desired });
    async function detail(kind: CorporateEditorialKind, id: string) {
      const response = await request(app)
        .get(`/api/v1/admin/${kind}/${id}`)
        .set("Authorization", admin);
      assert.equal(response.status, 200);
      return response.body.data;
    }
    function state(row: CorporateEditorialState) {
      return { position: row.position, isVisible: row.isVisible, isFeatured: row.isFeatured };
    }
    for (const kind of corporateEditorialKinds) {
      const [a, b] = ids[kind];
      const payload = [item(a), item(b, initial, later)];
      assert.equal((await request(app).patch(path(kind)).send({ items: payload })).status, 401);
      assert.equal((await patch(kind, payload, editor)).status, 403);
      assert.equal((await patch(kind, payload, author)).status, 403);
      const before = await detail(kind, a);
      const response = await patch(kind, payload);
      assert.equal(response.status, 200);
      assert.equal(corporateEditorialBatchResponseSchema.parse(response.body).data.updated, 2);
      assert.match(response.headers["cache-control"], /no-store/);
      const after = await detail(kind, a);
      assert.deepEqual(state(after), next);
      assert.deepEqual(state(await detail(kind, b)), later);
      const unchanged = (row: Record<string, unknown>) =>
        Object.fromEntries(
          Object.entries(row).filter(
            ([key]) => !["position", "isVisible", "isFeatured", "updatedAt"].includes(key),
          ),
        );
      assert.deepEqual(unchanged(after), unchanged(before));
      check(`${kind}: RBAC, atomic batch and unchanged content`);
    }
    const [a, b] = ids.services;
    assert.equal(
      (await patch("services", [item(a, next, later), item(a.toUpperCase(), next, later)])).status,
      400,
    );
    assert.equal((await patch("services", [item(a, next, next)])).status, 400);
    assert.equal(
      (await patch("services", [item(a, next, { ...later, position: -1 })])).status,
      400,
    );
    assert.equal((await patch("services", [])).status, 400);
    check("Invalid, duplicate and no-op batch validation");
    const stale = await patch("services", [item(a, next, later), item(b, initial, next)]);
    assert.equal(stale.status, 409);
    assert.equal(stale.body.error.code, "EDITORIAL_STATE_CONFLICT");
    assert.deepEqual(state(await detail("services", a)), next);
    assert.deepEqual(state(await detail("services", b)), later);
    check("Stale row aborts all changes");
    assert.equal((await patch("services", [item(a, next, later), item(randomUUID())])).status, 404);
    assert.deepEqual(state(await detail("services", a)), next);
    check("Missing row aborts all changes");
    const outcomes = await Promise.all([
      patch("services", [item(a, next, initial), item(b, later, next)]),
      patch("services", [item(b, later, initial), item(a, next, later)]),
    ]);
    assert.deepEqual(outcomes.map((r) => r.status).sort(), [200, 409]);
    const winner = outcomes[0]?.status === 200;
    assert.deepEqual(state(await detail("services", a)), winner ? initial : later);
    assert.deepEqual(state(await detail("services", b)), winner ? next : initial);
    check("Concurrent overlapping batches commit at most one complete result");
    const aState = state(await detail("services", a));
    const bBefore = await detail("services", b);
    const bState = state(bBefore);
    assert.equal(
      (await patch("services", [item(a, aState, { ...aState, position: bState.position })])).status,
      200,
    );
    assert.deepEqual(await detail("services", b), bBefore);
    const sorted = await request(app)
      .get("/api/v1/admin/services")
      .query({ search: fixturePrefix, sortBy: "position", sortOrder: "asc" })
      .set("Authorization", admin);
    assert.equal(sorted.status, 200);
    assert.deepEqual(
      sorted.body.data.map((row: { id: string }) => row.id),
      [a, b].sort(),
    );
    check("Equal positions are deterministic and unselected rows remain untouched");
  } finally {
    try {
      await prisma.$transaction(async (tx) => {
        await tx.caseStudy.deleteMany({ where: { id: { in: ids["case-studies"] } } });
        await tx.project.deleteMany({ where: { id: { in: ids.projects } } });
        await tx.testimonial.deleteMany({ where: { id: { in: ids.testimonials } } });
        await tx.client.deleteMany({ where: { id: { in: ids.clients } } });
        await tx.service.deleteMany({ where: { id: { in: ids.services } } });
        await tx.teamMember.deleteMany({ where: { id: { in: ids["team-members"] } } });
        await tx.faq.deleteMany({ where: { id: { in: ids.faqs } } });
        await tx.user.deleteMany({ where: { id: { in: users } } });
      });
    } finally {
      await disconnectDatabase();
    }
  }
  assert.equal(passed, 12);
  console.log(`[EDITORIAL_BATCH] ${passed}/12 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[EDITORIAL_BATCH] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-editorial-batch\.ts:\d+:\d+/)?.[0]
        : undefined,
  });
  process.exitCode = 1;
});
