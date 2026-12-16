import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { env } from "../src/config/env.js";
import { assertLocalStorage, parseStorageConfig } from "../src/config/storage.schema.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";
import { cvChecksum } from "../src/modules/career/career-cv.js";
import { deleteCareerCv } from "../src/modules/career/career-cv-storage.js";
import {
  jobApplicationAcceptedSchema,
  jobApplicationListResponseSchema,
  jobApplicationDetailResponseSchema,
} from "@corporate-web/contracts";
let passed = 0;
function check(label: string) {
  passed++;
  console.log(`[JOB_APPLICATION] PASS: ${label}`);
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
  assertLocalStorage(parseStorageConfig());
  assert.ok(
    process.env.PAGE_SMOKE_CSRF_KEY && env.AUTH_CSRF_SECRET === process.env.PAGE_SMOKE_CSRF_KEY,
  );
  assert.equal(env.CAREER_PRIVACY_NOTICE_VERSION, "career-smoke-v1");
  const users: string[] = [];
  const jobs: string[] = [];
  try {
    await connectDatabase();
    const hash = await hashPassword(randomUUID());
    async function user(role: "ADMIN" | "EDITOR" | "AUTHOR") {
      const u = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          displayName: "Application smoke",
          passwordHash: hash,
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
    const pub = "/api/v1/public/job-applications";
    const base = "/api/v1/admin/job-applications";
    const marker = randomUUID();
    const content = {
      title: "Synthetic engineer",
      slug: `application-${marker}`,
      department: "Engineering",
      location: "Istanbul",
      summary: "Synthetic summary",
      description: "Synthetic description",
    };
    const job = await prisma.jobOpening.create({
      data: {
        ...content,
        status: "PUBLISHED",
        publishedAt: new Date(),
        employmentType: "FULL_TIME",
        workplaceType: "HYBRID",
        translations: { create: { ...content, slug: `tr-${marker}`, locale: "tr" } },
      },
    });
    jobs.push(job.id);
    // Synthetic PDF envelope fixture; this does not exercise malware scanning.
    const bytes = Buffer.from("%PDF-1.7\nsynthetic smoke envelope\n%%EOF\n");
    const input = {
      jobId: job.id,
      fullName: "Synthetic applicant",
      email: `${marker}@example.invalid`,
      locale: "en",
      coverLetter: "Synthetic cover letter",
      privacyNoticeVersion: "career-smoke-v1",
      privacyNoticeAcknowledged: true,
      cvBase64: bytes.toString("base64"),
    };
    const submit = (body: object) => request(app).post(pub).send(body);
    const get = (url: string, token = admin) => request(app).get(url).set("Authorization", token);
    assert.equal((await request(app).get(base)).status, 401);
    for (const token of [editor, author]) assert.equal((await get(base, token)).status, 403);
    check("ADMIN-only private access");
    assert.equal((await submit({ ...input, status: "CLEAN" })).status, 400);
    assert.equal((await submit({ ...input, privacyNoticeVersion: "stale" })).status, 409);
    assert.equal(
      (
        await submit({
          ...input,
          cvBase64: Buffer.from("not PDF").toString("base64"),
          email: `${randomUUID()}@example.invalid`,
        })
      ).status,
      400,
    );
    assert.equal((await request(app).post(pub).type("text/plain").send("x")).status, 415);
    assert.equal(await prisma.jobApplication.count({ where: { jobId: job.id } }), 0);
    check("Strict input, notice, media type and invalid PDF");
    const accepted = await submit(input);
    assert.equal(accepted.status, 201);
    jobApplicationAcceptedSchema.parse(accepted.body);
    assert.equal(accepted.headers["cache-control"], "no-store");
    const row = await prisma.jobApplication.findFirstOrThrow({
      where: { jobId: job.id },
      include: { document: true },
    });
    const doc = row.document;
    assert.ok(doc);
    assert.equal(doc.status, "QUARANTINED");
    assert.equal(doc.scannedAt, null);
    assert.equal(doc.checksumSha256, cvChecksum(bytes));
    assert.equal(doc.sizeBytes, bytes.length);
    assert.equal(doc.storageKey, `career/cv/${doc.id}.pdf`);
    check("Atomic application and quarantined document persistence");
    const list = await get(`${base}?jobId=${job.id}&status=NEW`);
    assert.equal(list.status, 200);
    const items = jobApplicationListResponseSchema.parse(list.body).data;
    assert.equal(items.length, 1);
    assert.equal(items[0]?.id, row.id);
    assert.equal(list.headers["cache-control"], "private, no-store");
    const path = `${base}/${row.id}`;
    const detail = jobApplicationDetailResponseSchema.parse((await get(path)).body).data;
    assert.equal(detail.email, input.email);
    assert.equal(detail.document?.status, "QUARANTINED");
    assert.equal((await request(app).get(`${pub}/${row.id}`)).status, 404);
    assert.equal((await get(`${path}/cv`)).status, 409);
    assert.equal((await get(`${path}/cv`, editor)).status, 403);
    check("Minimized list, private detail and quarantine access guard");
    // TEST FIXTURE ONLY: simulate trusted scanner metadata on a synthetic envelope, never on a real CV.
    await prisma.jobApplicationDocument.update({
      where: { id: doc.id },
      data: { status: "CLEAN", scannedAt: new Date() },
    });
    const download = await get(`${path}/cv`).buffer(true);
    assert.equal(download.status, 200);
    assert.equal(download.headers["content-type"], "application/pdf");
    assert.equal(download.headers["content-disposition"], 'attachment; filename="cv.pdf"');
    assert.equal(Number(download.headers["content-length"]), bytes.length);
    assert.equal(download.headers["cache-control"], "private, no-store");
    await prisma.jobApplicationDocument.update({
      where: { id: doc.id },
      data: { checksumSha256: "0".repeat(64) },
    });
    assert.equal((await get(`${path}/cv`)).status, 503);
    await prisma.jobApplicationDocument.update({
      where: { id: doc.id },
      data: { checksumSha256: cvChecksum(bytes), status: "REJECTED", scannedAt: new Date() },
    });
    assert.equal((await get(`${path}/cv`)).status, 409);
    check("Authorized attachment and checksum/rejected-file guards");
    const patch = (status: string) =>
      request(app)
        .patch(`${path}/status`)
        .set("Authorization", admin)
        .send({ status, expectedVersion: 0 });
    const attempts = await Promise.all([patch("UNDER_REVIEW"), patch("REJECTED")]);
    assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 409]);
    assert.equal(await prisma.jobApplicationEvent.count({ where: { applicationId: row.id } }), 1);
    assert.equal(
      (
        await request(app)
          .post(`${path}/notes`)
          .set("Authorization", admin)
          .send({ body: "Synthetic staff note" })
      ).status,
      201,
    );
    assert.equal((await get(`${path}/notes`)).status, 200);
    assert.equal((await get(`${path}/events`)).status, 200);
    check("Concurrent status CAS, transactional event and notes");
    await prisma.jobOpening.update({
      where: { id: job.id },
      data: { status: "CLOSED", publishedAt: null },
    });
    assert.equal(
      (await submit({ ...input, email: `${randomUUID()}@example.invalid` })).status,
      404,
    );
    assert.equal(await prisma.jobApplication.count({ where: { jobId: job.id } }), 1);
    check("Closed job rejects application without an additional row");
    // Six attempts so far. Two invalid PDFs consume the remaining quota for the original email.
    for (let i = 0; i < 2; i++)
      assert.equal((await submit({ ...input, cvBase64: "!!!!" })).status, 400);
    const emailLimited = await submit(input);
    assert.equal(emailLimited.status, 429);
    assert.ok(Number(emailLimited.headers["retry-after"]) > 0);
    assert.equal((await submit({ ...input, website: "bot" })).status, 400);
    const ipLimited = await request(app).post(pub).set("X-Forwarded-For", "192.0.2.10").send(input);
    assert.equal(ipLimited.status, 429);
    assert.ok(Number(ipLimited.headers["retry-after"]) > 0);
    check("Email quota, IP quota and forwarded-address spoof protection");
  } finally {
    try {
      const docs = await prisma.jobApplicationDocument.findMany({
        where: { application: { jobId: { in: jobs } } },
        select: { id: true },
      });
      for (const doc of docs) {
        await deleteCareerCv(doc.id);
        await prisma.jobApplicationDocument.delete({ where: { id: doc.id } });
      }
      await prisma.jobApplication.deleteMany({ where: { jobId: { in: jobs } } });
      await prisma.jobOpening.deleteMany({ where: { id: { in: jobs } } });
      await prisma.authSession.deleteMany({ where: { userId: { in: users } } });
      await prisma.user.deleteMany({ where: { id: { in: users } } });
    } finally {
      await disconnectDatabase();
    }
  }
  console.log(`[JOB_APPLICATION] ${passed}/8 checks passed`);
}
main().catch((error: unknown) => {
  console.error("[JOB_APPLICATION] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-job-application\.ts:\d+:\d+/)?.[0]
        : undefined,
  });
  process.exitCode = 1;
});
