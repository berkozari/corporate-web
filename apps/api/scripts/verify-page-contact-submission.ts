import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { contactSubmissionResponseSchema } from "@corporate-web/contracts";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";

const marker = randomUUID();
const emails = [
  `contact-smoke-en-${marker}@example.invalid`,
  `contact-smoke-tr-${marker}@example.invalid`,
];
let passed = 0;
const check = (label: string) => console.log(`[CONTACT_SUBMISSION] PASS ${++passed}: ${label}`);

async function main() {
  const db = new URL(env.DATABASE_URL);
  const redis = new URL(env.REDIS_URL);
  const local = (url: URL) => ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  assert.ok(
    env.NODE_ENV !== "production" &&
      local(db) &&
      db.port === "5435" &&
      ["/corporate_web", "/corporate_web_test"].includes(db.pathname),
  );
  assert.ok(local(redis) && redis.port === "6382");
  assert.ok(
    process.env.PAGE_SMOKE_CSRF_KEY && env.AUTH_CSRF_SECRET === process.env.PAGE_SMOKE_CSRF_KEY,
  );
  assert.equal(env.CONTACT_PRIVACY_NOTICE_VERSION, "contact-smoke-v1");
  const url = "/api/v1/public/contact";
  const app = createApp();
  const input = {
    fullName: " Synthetic Visitor ",
    email: emails[0]!,
    subject: " Synthetic contact ",
    message: "Test inquiry only",
    locale: "en",
    privacyNoticeVersion: "contact-smoke-v1",
    privacyNoticeAcknowledged: true,
  };
  let attempts = 0;
  const post = (path = url) => {
    attempts++;
    return request(app).post(path);
  };
  const count = () => prisma.contactSubmission.count({ where: { email: { in: emails } } });
  try {
    await connectDatabase();
    const startedAt = Date.now();
    const result = await post().send(input);
    assert.equal(result.status, 201);
    assert.equal(result.headers["cache-control"], "no-store");
    assert.ok(contactSubmissionResponseSchema.safeParse(result.body).success);
    const row = await prisma.contactSubmission.findFirstOrThrow({ where: { email: emails[0] } });
    assert.ok(
      row.fullName === "Synthetic Visitor" &&
        row.subject === "Synthetic contact" &&
        row.message === input.message &&
        row.locale === "en" &&
        row.phone === null &&
        row.status === "NEW" &&
        row.version === 0 &&
        row.privacyNoticeVersion === input.privacyNoticeVersion,
    );
    assert.ok(
      row.privacyAcknowledgedAt.getTime() >= startedAt &&
        row.privacyAcknowledgedAt.getTime() <= Date.now(),
    );
    check("Anonymous JSON submission, private response and server-owned fields");

    const tr = await post().send({
      ...input,
      email: emails[1],
      locale: "tr",
      fullName: "Örnek Ziyaretçi",
      message: "Türkçe iletişim talebi",
      phone: "+90 555 010 0000",
    });
    assert.equal(tr.status, 201);
    assert.ok(contactSubmissionResponseSchema.safeParse(tr.body).success);
    const trRow = await prisma.contactSubmission.findFirstOrThrow({ where: { email: emails[1] } });
    assert.ok(
      trRow.locale === "tr" &&
        trRow.message === "Türkçe iletişim talebi" &&
        trRow.phone === "+90 555 010 0000",
    );
    check("Turkish input and optional phone persistence");

    const stale = await post().send({ ...input, privacyNoticeVersion: "stale-v1" });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.error.code, "CONTACT_NOTICE_VERSION_CONFLICT");
    for (const body of [
      { ...input, privacyNoticeAcknowledged: false },
      { ...input, status: "RESOLVED" },
      { ...input, locale: "de" },
      { ...input, message: " " },
    ]) {
      const invalid = await post().send(body);
      assert.equal(invalid.status, 400);
      assert.equal(invalid.headers["cache-control"], "no-store");
      assert.ok(!JSON.stringify(invalid.body).includes(marker));
    }
    assert.equal(await count(), 2);
    check("Privacy notice, strict validation, mass assignment and no extra writes");

    assert.equal((await post().type("form").send(input)).status, 415);
    assert.equal(
      (await post().set("Origin", "https://not-allowed.example.invalid").send(input)).status,
      403,
    );
    assert.equal((await post(`${url}?unexpected=1`).send(input)).status, 400);
    assert.equal((await post().type("application/json").send("{invalid")).status, 400);
    const oversized = await post().send({ ...input, message: "x".repeat(70 * 1024) });
    assert.equal(oversized.status, 413);
    assert.equal(oversized.headers["cache-control"], "no-store");
    assert.equal(await count(), 2);
    check("Content type, origin, query, malformed JSON and body size guards");

    assert.equal((await request(app).get(url)).status, 404);
    assert.equal((await request(app).get(`${url}/${row.id}`)).status, 404);
    assert.equal(
      await prisma.contactSubmissionEvent.count({
        where: { submissionId: { in: [row.id, trRow.id] } },
      }),
      0,
    );
    check("No public read endpoint or fake initial transition event");

    while (attempts < 20) assert.equal((await post().send({ ...input, message: "" })).status, 400);
    const limited = await post().set("X-Forwarded-For", "203.0.113.99").send(input);
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers["retry-after"]) > 0);
    assert.equal(limited.headers["cache-control"], "no-store");
    assert.equal(await count(), 2);
    check("Dedicated IP rate limit, spoofed forwarding header and no extra writes");
    console.log(`[CONTACT_SUBMISSION] ${passed}/6 checks passed`);
  } finally {
    try {
      await prisma.contactSubmission.deleteMany({ where: { email: { in: emails } } });
    } finally {
      await disconnectDatabase();
    }
  }
}
main().catch((error: unknown) => {
  console.error("[CONTACT_SUBMISSION] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack
            ?.split("\n")
            .find((line) => line.includes("verify-page-contact-submission.ts"))
            ?.trim()
        : undefined,
  });
  process.exitCode = 1;
});
