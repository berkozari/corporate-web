import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import {
  revisionResponseSchema,
  previewIssueResponseSchema,
  revisionPreviewResponseSchema,
  publicPageResponseSchema,
} from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";
let passed = 0;
function check(label: string) {
  console.log(`[REVISION_PREVIEW] PASS ${++passed}: ${label}`);
}
async function main() {
  const db = new URL(env.DATABASE_URL);
  const redis = new URL(env.REDIS_URL);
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
  const users: string[] = [],
    pages: string[] = [];
  try {
    await connectDatabase();
    const passwordHash = await hashPassword(randomUUID());
    async function user(role: "ADMIN" | "EDITOR" | "AUTHOR") {
      const u = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          displayName: "Revision preview smoke",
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
      editor = await user("EDITOR");
    const slug = `revision-preview-${randomUUID()}`;
    const page = await prisma.page.create({
      data: {
        title: "Live English",
        slug,
        body: "Original",
        status: "PUBLISHED",
        publishedAt: new Date(),
        createdById: admin.id,
        updatedById: admin.id,
      },
    });
    pages.push(page.id);
    await prisma.pageTranslation.create({
      data: {
        pageId: page.id,
        locale: "tr",
        title: "Canlı Türkçe",
        slug: `${slug}-tr`,
        body: "Orijinal",
      },
    });
    const app = createApp();
    const base = `/api/v1/admin/pages/${page.id}/revisions/working`;
    const grants = `${base}/preview-tokens`;
    const created = await request(app).post(base).set("Authorization", admin.header).send({});
    assert.equal(created.status, 201);
    let revision = revisionResponseSchema.parse(created.body).data;
    const save = async () => {
      const updated = await request(app)
        .put(base)
        .set("Authorization", admin.header)
        .send({
          revisionId: revision.id,
          expectedVersion: revision.lockVersion,
          snapshot: {
            ...revision.snapshot,
            page: { ...revision.snapshot.page, title: "Private English" },
          },
        });
      assert.equal(updated.status, 200);
      revision = revisionResponseSchema.parse(updated.body).data;
    };
    await save();
    const input = (locale: "en" | "tr" = "en") => ({
      revisionId: revision.id,
      expectedVersion: revision.lockVersion,
      locale,
      ttlSeconds: 900,
    });
    const issue = (body = input(), header = admin.header) =>
      request(app).post(grants).set("Authorization", header).send(body);
    const resolve = (token: string, locale = "en") =>
      request(app).post("/api/v1/preview/resolve").send({ token, locale });
    const parseGrant = (result: { status: number; body: unknown }) => {
      assert.equal(result.status, 201);
      return previewIssueResponseSchema.parse(result.body).data;
    };
    assert.equal((await request(app).post(grants).send(input())).status, 401);
    assert.equal((await issue(input(), editor.header)).status, 403);
    assert.equal((await issue({ ...input(), ttlSeconds: 901 })).status, 400);
    assert.equal(
      (await issue({ ...input(), expectedVersion: revision.lockVersion - 1 })).status,
      409,
    );
    check("Authorization, TTL and version guards");
    const en = parseGrant(await issue());
    const stored = await prisma.pagePreviewToken.findUniqueOrThrow({ where: { id: en.id } });
    assert.match(stored.tokenHash, /^[a-f0-9]{64}$/);
    assert.notEqual(stored.tokenHash, en.token);
    const preview = await resolve(en.token);
    assert.equal(preview.status, 200);
    assert.match(preview.headers["cache-control"], /no-store/);
    assert.match(preview.headers["x-robots-tag"], /noindex/);
    assert.equal(
      revisionPreviewResponseSchema.parse(preview.body).data.page.title,
      "Private English",
    );
    const live = await request(app).get(`/api/v1/public/pages/en/${slug}`);
    assert.equal(live.status, 200);
    assert.equal(publicPageResponseSchema.parse(live.body).data.title, "Live English");
    check("Digest storage, private headers and live isolation");
    assert.equal((await resolve(en.token, "tr")).status, 404);
    const tr = parseGrant(await issue(input("tr")));
    const turkish = await resolve(tr.token, "tr");
    assert.equal(turkish.status, 200);
    assert.equal(revisionPreviewResponseSchema.parse(turkish.body).data.page.title, "Canlı Türkçe");
    assert.ok(!JSON.stringify(turkish.body).includes("Private English"));
    check("Exact locale isolation");
    assert.equal(
      (await request(app).delete(`${grants}/${en.id}`).set("Authorization", editor.header)).status,
      403,
    );
    assert.equal(
      (await request(app).delete(`${grants}/${en.id}`).set("Authorization", admin.header)).status,
      204,
    );
    assert.equal((await resolve(en.token)).status, 404);
    assert.equal((await resolve("A".repeat(43))).status, 404);
    check("Revocation and unknown token");
    const exp = parseGrant(await issue());
    await prisma.pagePreviewToken.update({
      where: { id: exp.id },
      data: { createdAt: new Date(Date.now() - 120000), expiresAt: new Date(Date.now() - 60000) },
    });
    assert.equal((await resolve(exp.token)).status, 404);
    check("Expired grant rejected");
    await save();
    assert.equal((await resolve(tr.token, "tr")).status, 404);
    const fresh = parseGrant(await issue());
    assert.equal((await resolve(fresh.token)).status, 200);
    check("Old version invalidated after edit");
    for (const action of ["SUBMIT_FOR_REVIEW", "APPROVE"]) {
      const response = await request(app)
        .post(`${base}/transition`)
        .set("Authorization", admin.header)
        .send({ revisionId: revision.id, expectedVersion: revision.lockVersion, action });
      assert.equal(response.status, 200);
      revision = revisionResponseSchema.parse(response.body).data;
    }
    const approved = parseGrant(await issue());
    const pub = await request(app)
      .post(`${base}/publish`)
      .set("Authorization", admin.header)
      .send({ revisionId: revision.id, expectedVersion: revision.lockVersion });
    assert.equal(pub.status, 200);
    assert.equal((await resolve(approved.token)).status, 404);
    check("Approved preview invalidated by publication");
    await prisma.page.delete({ where: { id: page.id } });
    assert.equal(await prisma.pagePreviewToken.count({ where: { revisionId: revision.id } }), 0);
    check("Page deletion cascades preview grants");
    assert.equal(passed, 8);
    console.log(`[REVISION_PREVIEW] ${passed}/8 checks passed`);
  } finally {
    try {
      if (pages.length) await prisma.page.deleteMany({ where: { id: { in: pages } } });
      if (users.length) await prisma.user.deleteMany({ where: { id: { in: users } } });
    } finally {
      await disconnectDatabase();
    }
  }
}
void main().catch((error: unknown) => {
  console.error("[REVISION_PREVIEW] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-revision-preview\.ts:\d+:\d+/)?.[0]
        : undefined,
    ...(error instanceof assert.AssertionError &&
    typeof error.actual === "number" &&
    typeof error.expected === "number"
      ? { actual: error.actual, expected: error.expected }
      : {}),
  });
  process.exitCode = 1;
});
