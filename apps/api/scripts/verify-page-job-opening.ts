import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import {
  jobOpeningAdminListResponseSchema,
  jobOpeningAdminDetailResponseSchema,
  publicJobOpeningListResponseSchema,
  publicJobOpeningDetailResponseSchema,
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
  console.log(`[JOB_OPENING] PASS: ${label}`);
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
  const jobs: string[] = [];
  try {
    await connectDatabase();
    const passwordHash = await hashPassword(randomUUID());
    async function user(role: "ADMIN" | "EDITOR" | "AUTHOR") {
      const u = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          displayName: "Job smoke",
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
    const base = "/api/v1/admin/job-openings";
    const pub = "/api/v1/public/job-openings";
    const marker = randomUUID();
    const content = {
      title: "Synthetic engineer",
      slug: `engineer-${marker}`,
      department: "Engineering",
      location: "Istanbul",
      summary: "Synthetic summary",
      description: "Synthetic job description",
    };
    const draft = { ...content, employmentType: "FULL_TIME", workplaceType: "HYBRID" };
    const translation = {
      ...content,
      title: "Sentetik mühendis",
      slug: `muhendis-${marker}`,
      locale: "tr",
    };
    const get = (url: string, token = admin.header) =>
      request(app).get(url).set("Authorization", token);
    const post = (url: string, body: object, token = admin.header) =>
      request(app).post(url).set("Authorization", token).send(body);
    const put = (url: string, body: object) =>
      request(app).put(url).set("Authorization", admin.header).send(body);
    const patch = (url: string, body: object) =>
      request(app).patch(url).set("Authorization", admin.header).send(body);
    const del = (url: string, body: object) =>
      request(app).delete(url).set("Authorization", admin.header).send(body);
    const parse = (body: unknown) => jobOpeningAdminDetailResponseSchema.parse(body).data;
    async function create(suffix = "") {
      const response = await post(base, { ...draft, slug: `${draft.slug}${suffix}` });
      assert.equal(response.status, 201);
      const row = parse(response.body);
      jobs.push(row.id);
      return row;
    }
    assert.equal((await request(app).get(base)).status, 401);
    for (const token of [editor.header, author.header]) {
      assert.equal((await get(base, token)).status, 403);
      assert.equal((await post(base, draft, token)).status, 403);
    }
    check("Authentication and ADMIN-only permissions");
    assert.equal((await post(base, { ...draft, status: "PUBLISHED" })).status, 400);
    const a = await create();
    const path = `${base}/${a.id}`;
    const en = `${pub}/en/${a.slug}`;
    const tr = `${pub}/tr/${translation.slug}`;
    assert.equal(a.version, 0);
    assert.equal(a.status, "DRAFT");
    assert.equal(a.publishedAt, null);
    assert.equal((await post(base, draft)).status, 409);
    assert.equal((await request(app).get(en)).status, 404);
    const list = await get(
      `${base}?status=DRAFT&employmentType=FULL_TIME&workplaceType=HYBRID&limit=1`,
    );
    assert.equal(list.status, 200);
    const listed = jobOpeningAdminListResponseSchema.parse(list.body);
    assert.equal(listed.data.length, 1);
    assert.ok(listed.meta.pagination.total >= 1);
    assert.equal(list.headers["cache-control"], "private, no-store");
    assert.equal((await get(`${base}?limit=51`)).status, 400);
    assert.equal((await get(`${base}/${randomUUID()}`)).status, 404);
    check("Draft creation, validation, unique slug and listing");
    assert.equal(
      (await patch(`${path}/status`, { status: "PUBLISHED", expectedVersion: 0 })).status,
      409,
    );
    assert.equal(
      (await put(`${path}/translations/tr`, { ...translation, expectedVersion: 0 })).status,
      200,
    );
    assert.equal((await put(path, { ...draft, expectedVersion: 0 })).status, 409);
    const other = await create("-other");
    const otherPath = `${base}/${other.id}`;
    assert.equal(
      (await put(`${otherPath}/translations/tr`, { ...translation, expectedVersion: 0 })).status,
      409,
    );
    assert.equal(parse((await get(otherPath)).body).version, 0);
    assert.equal(
      (await put(`${path}/translations/tr`, { ...translation, locale: "en", expectedVersion: 1 }))
        .status,
      400,
    );
    const replaced = await put(otherPath, {
      ...draft,
      slug: other.slug,
      applicationDeadline: new Date(Date.now() - 60000).toISOString(),
      expectedVersion: 0,
    });
    assert.equal(replaced.status, 200);
    assert.equal(parse(replaced.body).version, 1);
    assert.equal(
      (
        await put(`${otherPath}/translations/tr`, {
          ...translation,
          slug: `${translation.slug}-other`,
          expectedVersion: 1,
        })
      ).status,
      200,
    );
    assert.equal(
      (await patch(`${otherPath}/status`, { status: "PUBLISHED", expectedVersion: 2 })).status,
      409,
    );
    assert.equal(parse((await get(otherPath)).body).version, 2);
    check("Bilingual draft, stale version and duplicate translation rollback");
    const published = await patch(`${path}/status`, { status: "PUBLISHED", expectedVersion: 1 });
    assert.equal(published.status, 200);
    assert.equal(parse(published.body).version, 2);
    assert.equal((await put(path, { ...draft, expectedVersion: 2 })).status, 409);
    assert.equal((await del(`${path}/translations/tr`, { expectedVersion: 2 })).status, 409);
    const live = await request(app).get(en);
    assert.equal(live.status, 200);
    assert.equal(live.headers["cache-control"], "no-store");
    const enItem = publicJobOpeningDetailResponseSchema.parse(live.body).data;
    const trItem = publicJobOpeningDetailResponseSchema.parse(
      (await request(app).get(tr)).body,
    ).data;
    assert.equal(enItem.alternateSlug, translation.slug);
    assert.equal(trItem.alternateSlug, draft.slug);
    assert.equal(trItem.title, translation.title);
    assert.equal((await request(app).get(`${pub}/tr/${draft.slug}`)).status, 404);
    assert.equal((await request(app).get(`${pub}/en/${translation.slug}`)).status, 404);
    assert.equal((await request(app).get(`${pub}/de/${draft.slug}`)).status, 404);
    check("Atomic publication, immutable live edits and strict locale routing");
    const filterUrl = `${pub}?locale=tr&employmentType=FULL_TIME&workplaceType=HYBRID`;
    const expected = await prisma.jobOpening.findMany({
      where: {
        status: "PUBLISHED",
        publishedAt: { lte: new Date() },
        OR: [{ applicationDeadline: null }, { applicationDeadline: { gt: new Date() } }],
        employmentType: "FULL_TIME",
        workplaceType: "HYBRID",
        summary: { not: "" },
        description: { not: "" },
        translations: { some: { locale: "tr", summary: { not: "" }, description: { not: "" } } },
      },
      orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
      select: { id: true },
      take: 2,
    });
    for (const page of [1, 2]) {
      const result = await request(app).get(`${filterUrl}&page=${page}&limit=1`);
      assert.equal(result.status, 200);
      assert.equal(
        publicJobOpeningListResponseSchema.parse(result.body).data[0]?.id,
        expected[page - 1]?.id,
      );
    }
    const excluded = await request(app).get(`${pub}?locale=en&employmentType=INTERNSHIP`);
    assert.equal(excluded.status, 200);
    assert.ok(
      publicJobOpeningListResponseSchema
        .parse(excluded.body)
        .data.every((item) => item.employmentType === "INTERNSHIP" && item.id !== a.id),
    );
    assert.equal((await request(app).get(`${pub}?locale=en&status=DRAFT`)).status, 400);
    await prisma.jobOpening.update({
      where: { id: a.id },
      data: { applicationDeadline: new Date(Date.now() - 1000) },
    });
    assert.equal((await request(app).get(en)).status, 404);
    assert.equal((await request(app).get(tr)).status, 404);
    await prisma.jobOpening.update({ where: { id: a.id }, data: { applicationDeadline: null } });
    check("Public pagination, filters and expired job protection");
    assert.equal(
      (await patch(`${path}/status`, { status: "CLOSED", expectedVersion: 2 })).status,
      200,
    );
    assert.equal((await request(app).get(en)).status, 404);
    assert.equal(
      (await patch(`${path}/status`, { status: "DRAFT", expectedVersion: 3 })).status,
      200,
    );
    const parallel = await Promise.all([
      put(path, { ...draft, title: "Updated", expectedVersion: 4 }),
      put(`${path}/translations/tr`, { ...translation, expectedVersion: 4 }),
    ]);
    assert.deepEqual(parallel.map((r) => r.status).sort(), [200, 409]);
    assert.equal(parse((await get(path)).body).version, 5);
    assert.equal((await del(`${path}/translations/tr`, { expectedVersion: 5 })).status, 200);
    assert.equal(
      (await patch(`${path}/status`, { status: "PUBLISHED", expectedVersion: 6 })).status,
      409,
    );
    check("Close, reopen, concurrent parent CAS and translation removal");
    await prisma.jobApplication.create({
      data: {
        jobId: a.id,
        fullName: "Synthetic candidate",
        email: `${marker}@example.invalid`,
        locale: "en",
        privacyNoticeVersion: "career-fixture",
      },
    });
    assert.equal((await del(path, { expectedVersion: 6 })).status, 409);
    assert.equal(
      (await patch(`${path}/status`, { status: "ARCHIVED", expectedVersion: 6 })).status,
      200,
    );
    assert.equal(
      (await patch(`${path}/status`, { status: "DRAFT", expectedVersion: 7 })).status,
      409,
    );
    assert.equal((await del(path, { expectedVersion: 7 })).status, 409);
    assert.equal((await del(otherPath, { expectedVersion: 0 })).status, 409);
    assert.equal((await del(otherPath, { expectedVersion: 2 })).status, 204);
    assert.equal((await get(otherPath)).status, 404);
    check("Application-linked deletion protection, terminal archive and draft deletion");
  } finally {
    try {
      await prisma.jobApplication.deleteMany({ where: { jobId: { in: jobs } } });
      await prisma.jobOpening.deleteMany({ where: { id: { in: jobs } } });
      await prisma.user.deleteMany({ where: { id: { in: users } } });
    } finally {
      await disconnectDatabase();
    }
  }
  assert.equal(passed, 7);
  console.log(`[JOB_OPENING] ${passed}/7 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[JOB_OPENING] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-job-opening\.ts:\d+:\d+/)?.[0]
        : undefined,
  });
  process.exitCode = 1;
});
