import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Redis } from "ioredis";
import request from "supertest";
import {
  contactSubmissionResponseSchema,
  type CreateContactSubmissionInput,
} from "@corporate-web/contracts";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { contactAbuseKeys, createContactAbuseGuard } from "../src/modules/contact/contact-abuse.js";

const marker = randomUUID();
const emails = [0, 1, 2].map((i) => `contact-abuse-${marker}-${i}@example.invalid`);
let passed = 0;
const check = (label: string) => console.log(`[CONTACT_ABUSE] PASS ${++passed}: ${label}`);

async function main() {
  const db = new URL(env.DATABASE_URL);
  const redisUrl = new URL(env.REDIS_URL);
  const local = (url: URL) => ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  assert.ok(
    env.NODE_ENV !== "production" &&
      local(db) &&
      db.port === "5435" &&
      ["/corporate_web", "/corporate_web_test"].includes(db.pathname),
  );
  assert.ok(local(redisUrl) && redisUrl.port === "6382");
  assert.ok(
    process.env.PAGE_SMOKE_CSRF_KEY && env.AUTH_CSRF_SECRET === process.env.PAGE_SMOKE_CSRF_KEY,
  );
  assert.equal(env.CONTACT_PRIVACY_NOTICE_VERSION, "contact-smoke-v1");
  const redis = new Redis(env.REDIS_URL, {
    lazyConnect: true,
    maxRetriesPerRequest: 0,
    retryStrategy: () => null,
    connectTimeout: 750,
    commandTimeout: 750,
  });
  redis.on("error", () => {
    /* handled below */
  });
  const input: CreateContactSubmissionInput = {
    fullName: "Synthetic Visitor",
    email: emails[0]!,
    phone: null,
    subject: "Synthetic inquiry",
    message: "Synthetic text",
    locale: "en",
    privacyNoticeVersion: "contact-smoke-v1",
    privacyNoticeAcknowledged: true,
  };
  const app = createApp();
  const post = (body: unknown) =>
    request(app)
      .post("/api/v1/public/contact")
      .send(body as object);
  const count = () =>
    prisma.contactSubmission.count({
      where: { email: { in: [...emails, emails[0]!.toUpperCase()] } },
    });
  const keys = new Set<string>();
  const track = (body: CreateContactSubmissionInput) => {
    const result = contactAbuseKeys(env.AUTH_CSRF_SECRET, body);
    result.forEach((key) => keys.add(key));
    return result;
  };
  try {
    await connectDatabase();
    await redis.connect();
    const [duplicateKey, emailKey, globalKey] = track(input);
    const honeypot = await post({ ...input, website: "bot" });
    assert.equal(honeypot.status, 400);
    assert.equal(await count(), 0);
    assert.equal(await redis.exists(duplicateKey, emailKey, globalKey), 0);
    check("Honeypot rejects without reserving quota or storing a row");

    const results = await Promise.all([post({ ...input, website: "" }), post(input)]);
    assert.deepEqual(results.map((result) => result.status).sort(), [201, 409]);
    const success = results.find((result) => result.status === 201)!;
    const duplicate = results.find((result) => result.status === 409)!;
    assert.ok(contactSubmissionResponseSchema.safeParse(success.body).success);
    assert.equal(duplicate.body.error.code, "CONTACT_DUPLICATE_SUBMISSION");
    assert.ok(
      Number(duplicate.headers["retry-after"]) > 0 &&
        Number(duplicate.headers["retry-after"]) <= 600,
    );
    assert.equal(duplicate.headers["cache-control"], "no-store");
    assert.equal(await count(), 1);
    assert.equal(await redis.get(emailKey), "1");
    assert.equal(await redis.get(globalKey), "1");
    check("Concurrent duplicate is reserved atomically; one database row");

    const normalized = {
      ...input,
      email: input.email.toUpperCase(),
      message: "  Synthetic\ntext  ",
    };
    const repeated = await post(normalized);
    assert.equal(repeated.status, 409);
    assert.ok(!JSON.stringify(repeated.body).includes(marker));
    assert.ok((await redis.ttl(duplicateKey)) > 0 && (await redis.ttl(duplicateKey)) <= 600);
    assert.equal(await count(), 1);
    check("Normalized fingerprint, bounded TTL and PII-free response");

    for (let i = 1; i <= 5; i++) {
      const body = {
        ...input,
        email: input.email.toUpperCase(),
        message: `Different inquiry ${i}`,
      };
      track(body);
      const response = await post(body);
      assert.equal(response.status, i <= 4 ? 201 : 429);
      if (i === 5) assert.ok(Number(response.headers["retry-after"]) > 0);
    }
    assert.equal(await count(), 5);
    assert.equal(await redis.get(emailKey), "5");
    assert.equal(await redis.get(globalKey), "5");
    check("Email quota spans case variants; denied email does not consume global quota");

    const other = { ...input, email: emails[1]!, locale: "tr" as const };
    track(other);
    assert.equal((await post(other)).status, 201);
    assert.equal(await count(), 6);
    await redis.set(globalKey, "300", "EX", 900); // Only this smoke's random HMAC namespace.
    const third = { ...input, email: emails[2]! };
    const [thirdDuplicate, thirdEmail] = track(third);
    const capped = await post(third);
    assert.equal(capped.status, 429);
    assert.ok(Number(capped.headers["retry-after"]) > 0);
    assert.equal(await redis.exists(thirdDuplicate, thirdEmail), 0);
    assert.equal(await count(), 6);
    check("Global quota blocks new submissions without reserving them");

    // Model expiration without a ten-minute sleep: remove only this test's keys.
    await redis.del(duplicateKey, emailKey, globalKey);
    assert.equal((await post(input)).status, 201);
    assert.equal(await count(), 7);
    check("Expired reservation permits a new submission");

    // Use a synthetically reserved key without writing a row to model ambiguous DB failure.
    const guard = createContactAbuseGuard(env.REDIS_URL, env.AUTH_CSRF_SECRET);
    const uncertain = { ...third, message: "Uncertain write" };
    track(uncertain);
    assert.equal((await guard(uncertain)).kind, "allowed");
    assert.equal((await post(uncertain)).status, 409);
    assert.equal(await count(), 7);
    check("Uncertain write reservation never returns false success");
    console.log(`[CONTACT_ABUSE] ${passed}/7 checks passed`);
  } finally {
    try {
      await prisma.contactSubmission.deleteMany({
        where: { email: { in: [...emails, emails[0]!.toUpperCase()] } },
      });
    } finally {
      try {
        if (keys.size && redis.status === "ready") await redis.del(...keys);
      } finally {
        redis.disconnect();
        await disconnectDatabase();
      }
    }
  }
}
main().catch((error: unknown) => {
  console.error("[CONTACT_ABUSE] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack
            ?.split("\n")
            .find((line) => line.includes("verify-page-contact-abuse.ts"))
            ?.trim()
        : undefined,
  });
  process.exitCode = 1;
});
