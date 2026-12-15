import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import {
  caseStudyDetailResponseSchema,
  caseStudyListResponseSchema,
  caseStudyTranslationResponseSchema,
  caseStudyTranslationListResponseSchema,
  caseStudyMediaResponseSchema,
} from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";
import { createMediaIdentity } from "../src/modules/media/media-domain.js";
import { caseStudyMediaKey } from "../src/modules/corporate-content/case-study.repository.js";
import { requestMediaDeletion } from "../src/modules/media/media-deletion.js";

let passed = 0;
function check(label: string): void {
  passed++;
  console.log(`[CASE_STUDY_MANAGEMENT] PASS: ${label}`);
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
  const assets: string[] = [];
  const caseStudies: string[] = [];
  const fixtureProjects: string[] = [];
  const prefix = `case-study-smoke-${randomUUID()}`;
  try {
    await connectDatabase();
    const passwordHash = await hashPassword(randomUUID());
    async function user(role: "ADMIN" | "EDITOR" | "AUTHOR") {
      const u = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          displayName: "CaseStudy HTTP smoke",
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
    async function asset(ready: boolean) {
      const identity = createMediaIdentity();
      await prisma.mediaAsset.create({
        data: {
          ...identity,
          originalFilename: "fixture.png",
          kind: "IMAGE",
          expectedMimeType: "image/png",
          expectedSizeBytes: 8n,
          uploadExpiresAt: new Date(Date.now() + 600000),
          ...(ready
            ? {
                status: "READY",
                mimeType: "image/png",
                sizeBytes: 8n,
                checksumSha256: "a".repeat(64),
                width: 1,
                height: 1,
              }
            : {}),
        },
      });
      assets.push(identity.id);
      return identity.id;
    }
    const admin = await user("ADMIN");
    const editor = await user("EDITOR");
    const author = await user("AUTHOR");
    const app = createApp();
    const base = "/api/v1/admin/case-studies";
    async function fixtureProject(suffix: string) {
      const row = await prisma.project.create({
        data: { title: prefix, slug: `${prefix}-${suffix}` },
      });
      fixtureProjects.push(row.id);
      return row.id;
    }
    const parentA = await fixtureProject("parent-a");
    const parentB = await fixtureProject("parent-b");
    const parentC = await fixtureProject("parent-c");
    const parentD = await fixtureProject("parent-d");
    const payload = {
      title: `${prefix} Alpha`,
      slug: `${prefix}-a`,
      problem: "Keep problem",
      solution: "Keep solution",
      outcome: "Keep outcome",
      position: 5,
      isFeatured: true,
      projectId: parentA,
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
      assert.equal((await patch(path, { title: "Denied" }, actor)).status, 403);
      assert.equal((await remove(path, actor)).status, 403);
      assert.equal(
        (
          await put(
            `${path}/translations/tr`,
            { locale: "tr", title: "Denied", slug: "denied" },
            actor,
          )
        ).status,
        403,
      );
      assert.equal((await patch(`${path}/media`, { coverMediaId: null }, actor)).status, 403);
    }
    check("Authentication and default-deny permissions");
    async function create(data: object) {
      const response = await post(data);
      assert.equal(response.status, 201);
      const row = caseStudyDetailResponseSchema.parse(response.body).data;
      caseStudies.push(row.id);
      assert.match(response.headers["cache-control"], /no-store/);
      return row;
    }
    const a = await create(payload);
    const b = await create({
      title: `${prefix} Beta`,
      slug: `${prefix}-b`,
      position: 1,
      projectId: parentB,
    });
    assert.equal(a.isVisible, false);
    assert.equal(b.isFeatured, false);
    assert.equal(b.problem, "");
    const relationAdmin = await user("ADMIN");
    assert.equal(a.projectId, parentA);
    assert.equal((await post({ ...payload, slug: `${prefix}-other` }, relationAdmin)).status, 409);
    assert.equal((await post({ ...payload, projectId: randomUUID() }, relationAdmin)).status, 404);
    assert.equal((await post({ ...payload, projectId: parentC }, relationAdmin)).status, 409);
    assert.equal((await patch(`/${a.id}`, { projectId: parentB }, relationAdmin)).status, 400);
    assert.deepEqual(
      caseStudyListResponseSchema
        .parse((await get(`?projectId=${parentA}`)).body)
        .data.map((item) => item.id),
      [a.id],
    );
    const concurrent = await Promise.all([
      post({ ...payload, slug: `${prefix}-race-a`, projectId: parentD }, relationAdmin),
      post({ ...payload, slug: `${prefix}-race-b`, projectId: parentD }, relationAdmin),
    ]);
    assert.deepEqual(concurrent.map((response) => response.status).sort(), [201, 409]);
    const winner = concurrent.find((response) => response.status === 201);
    assert.ok(winner);
    const raceId = caseStudyDetailResponseSchema.parse(winner.body).data.id;
    caseStudies.push(raceId);
    assert.equal(await prisma.caseStudy.count({ where: { projectId: parentD } }), 1);
    assert.equal((await remove(`/${raceId}`, relationAdmin)).status, 204);
    check("Project relation, concurrent uniqueness, immutable parent and filter");
    check("Create and editorial defaults");
    assert.equal((await post({ ...payload, projectId: parentC })).status, 409);
    assert.equal((await post({ ...payload, slug: "Invalid slug" })).status, 400);
    assert.equal((await patch(`/${a.id}`, {})).status, 400);
    assert.equal((await patch(`/${a.id}`, { status: "PUBLISHED" })).status, 400);
    assert.equal((await get("/invalid")).status, 400);
    check("Strict validation and unique English slug");
    const updated = await patch(`/${a.id}`, { title: `${prefix} Updated`, isVisible: true });
    assert.equal(updated.status, 200);
    const row = caseStudyDetailResponseSchema.parse(updated.body).data;
    assert.equal(row.problem, payload.problem);
    assert.equal(row.solution, payload.solution);
    assert.equal(row.position, 5);
    assert.equal(row.isFeatured, true);
    assert.equal((await patch(`/${a.id}`, { slug: b.slug })).status, 409);
    assert.equal((await get(`/${a.id}`)).status, 200);
    check("PATCH preserves omitted fields and maps conflicts");
    const first = await get(`?search=${prefix}&limit=1&page=1`);
    assert.equal(first.status, 200);
    const list = caseStudyListResponseSchema.parse(first.body);
    assert.equal(list.meta.pagination.total, 2);
    assert.equal(list.data[0]?.id, b.id);
    assert.equal(list.meta.pagination.hasNextPage, true);
    const second = caseStudyListResponseSchema.parse(
      (await get(`?search=${prefix}&limit=1&page=2`)).body,
    );
    assert.equal(second.data[0]?.id, a.id);
    const visible = caseStudyListResponseSchema.parse(
      (await get(`?search=${prefix}&isVisible=true&isFeatured=true`)).body,
    );
    assert.deepEqual(
      visible.data.map((item) => item.id),
      [a.id],
    );
    const hidden = caseStudyListResponseSchema.parse(
      (await get(`?search=${prefix}&isVisible=false`)).body,
    );
    assert.deepEqual(
      hidden.data.map((item) => item.id),
      [b.id],
    );
    assert.equal((await get("?limit=101")).status, 400);
    check("Pagination, search, filters and deterministic order");
    const path = `/${a.id}/translations/tr`;
    const tr = {
      locale: "tr",
      title: `${prefix} Türkçe`,
      slug: `${prefix}-tr`,
      problem: "Türkçe içerik",
    };
    assert.equal((await get(path)).status, 404);
    const translated = await put(path, tr);
    assert.equal(translated.status, 200);
    assert.equal(caseStudyTranslationResponseSchema.parse(translated.body).data.slug, tr.slug);
    assert.equal((await put(`/${b.id}/translations/tr`, tr)).status, 409);
    assert.equal((await put(`/${a.id}/translations/en`, tr)).status, 400);
    assert.equal((await put(path, { ...tr, locale: "en" })).status, 400);
    assert.equal((await put(path, { ...tr, title: `${prefix} Türkçe güncel` })).status, 200);
    assert.equal(
      caseStudyTranslationListResponseSchema.parse((await get(`/${a.id}/translations`)).body).data
        .length,
      1,
    );
    assert.equal(
      caseStudyListResponseSchema.parse(
        (await get(`?search=${encodeURIComponent(`${prefix} Türkçe`)}`)).body,
      ).data[0]?.id,
      a.id,
    );
    assert.equal((await remove(path)).status, 204);
    assert.equal((await get(path)).status, 404);
    assert.equal((await put(path, tr)).status, 200);
    check("Turkish upsert, search, conflicts and deletion");
    const ready = await asset(true);
    const replacement = await asset(true);
    const pending = await asset(false);
    const media = `/${a.id}/media`;
    assert.equal(
      caseStudyMediaResponseSchema.parse((await get(media)).body).data.coverMediaId,
      null,
    );
    assert.equal((await patch(media, { coverMediaId: pending })).status, 409);
    assert.equal((await patch(media, { coverMediaId: randomUUID() })).status, 404);
    assert.equal((await patch(media, { coverMediaId: ready })).status, 200);
    assert.equal(
      await prisma.mediaReference.count({
        where: { ownerKey: caseStudyMediaKey(a.id), mediaAssetId: ready },
      }),
      1,
    );
    await assert.rejects(() => requestMediaDeletion(ready), { code: "MEDIA_IN_USE" });
    assert.equal((await patch(media, { coverMediaId: pending })).status, 409);
    assert.equal(
      caseStudyMediaResponseSchema.parse((await get(media)).body).data.coverMediaId,
      ready,
    );
    assert.equal((await patch(media, { coverMediaId: replacement })).status, 200);
    assert.equal(
      await prisma.mediaReference.count({
        where: { ownerKey: caseStudyMediaKey(a.id), mediaAssetId: ready },
      }),
      0,
    );
    assert.equal((await patch(media, { coverMediaId: null })).status, 200);
    assert.equal(
      await prisma.mediaReference.count({ where: { ownerKey: caseStudyMediaKey(a.id) } }),
      0,
    );
    assert.equal((await patch(media, { coverMediaId: ready })).status, 200);
    check("Media readiness, atomic replacement, detach and deletion protection");
    assert.equal((await request(app).get("/api/v1/public/case-studies")).status, 404);
    assert.equal((await remove(`/${a.id}`)).status, 204);
    assert.equal(await prisma.caseStudyTranslation.count({ where: { caseStudyId: a.id } }), 0);
    assert.equal(
      await prisma.mediaReference.count({ where: { ownerKey: caseStudyMediaKey(a.id) } }),
      0,
    );
    assert.equal((await get(`/${a.id}`)).status, 404);
    assert.equal((await patch(`/${a.id}`, { title: "Missing" })).status, 404);
    assert.equal((await remove(`/${a.id}`)).status, 404);
    check("Delete cascade, media cleanup and no public endpoint");
  } finally {
    try {
      const rows = await prisma.caseStudy.findMany({
        where: { OR: [{ id: { in: caseStudies } }, { slug: { startsWith: prefix } }] },
        select: { id: true },
      });
      await prisma.$transaction(async (tx) => {
        await tx.mediaReference.deleteMany({
          where: { ownerKey: { in: rows.map((row) => caseStudyMediaKey(row.id)) } },
        });
        await tx.caseStudy.deleteMany({ where: { id: { in: rows.map((row) => row.id) } } });
        await tx.project.deleteMany({ where: { id: { in: fixtureProjects } } });
        await tx.mediaAsset.deleteMany({ where: { id: { in: assets } } });
        await tx.user.deleteMany({ where: { id: { in: users } } });
      });
    } finally {
      await disconnectDatabase();
    }
  }
  assert.equal(passed, 9);
  console.log(`[CASE_STUDY_MANAGEMENT] ${passed}/9 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[CASE_STUDY_MANAGEMENT] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-case-studies\.ts:\d+:\d+/)?.[0]
        : undefined,
  });
  process.exitCode = 1;
});
