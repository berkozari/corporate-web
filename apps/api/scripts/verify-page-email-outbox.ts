import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import request from "supertest";
import { z } from "zod";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { parseEmailConfig } from "../src/config/email.schema.js";
import { assertLocalStorage, parseStorageConfig } from "../src/config/storage.schema.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { ContactSubmissionRepository } from "../src/modules/contact/contact-submission.repository.js";
import { deleteCareerCv } from "../src/modules/career/career-cv-storage.js";
import { renderEmail } from "../src/modules/email/email-templates.js";
import { EmailDelivery, EmailDeliveryError } from "../src/modules/email/email-delivery.js";
import {
  createEmailOutbox,
  deliverEmailJob,
  dueEmailJobs,
  expireEmailLeases,
  retryFailedEmail,
} from "../src/modules/email/email-outbox.js";
import {
  createEmailQueue,
  createEmailWorker,
  dispatchDueEmails,
} from "../src/modules/email/email-queue.js";
import { emailJobId, EMAIL_JOB } from "../src/modules/email/email-outbox-policy.js";
const policy = { enabled: true, acknowledgments: true };
let passed = 0;
const check = (label: string) => console.log(`[EMAIL_OUTBOX] PASS ${++passed}: ${label}`);
const listSchema = z.object({
  messages: z.array(
    z.object({
      ID: z.string(),
      From: z.object({ Address: z.string() }),
      To: z.array(z.object({ Address: z.string() })),
      Subject: z.string(),
    }),
  ),
});
async function main() {
  const db = new URL(env.DATABASE_URL);
  const redis = new URL(env.REDIS_URL);
  assert.ok(
    env.NODE_ENV !== "production" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(db.hostname) &&
      db.port === "5435" &&
      ["/corporate_web", "/corporate_web_test"].includes(db.pathname),
  );
  assert.ok(
    redis.protocol === "redis:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(redis.hostname) &&
      redis.port === "6382",
  );
  assertLocalStorage(parseStorageConfig());
  assert.equal(process.env.EMAIL_OUTBOX_ENABLED, "true");
  assert.equal(process.env.EMAIL_ACKNOWLEDGMENTS_ENABLED, "true");
  assert.equal(env.CONTACT_PRIVACY_NOTICE_VERSION, "contact-smoke-v1");
  assert.equal(env.CAREER_PRIVACY_NOTICE_VERSION, "career-smoke-v1");
  const token = randomUUID();
  const senderAddress = `sender-${token}@example.invalid`;
  const contactAddress = `contact-${token}@example.invalid`;
  const careerAddress = `career-${token}@example.invalid`;
  const contactAdmin = `contact-admin-${token}@example.invalid`;
  const careerAdmin = `career-admin-${token}@example.invalid`;
  const retryAddress = `retry-${token}@example.invalid`;
  const addresses = [contactAddress, careerAddress, contactAdmin, careerAdmin];
  const config = parseEmailConfig({
    NODE_ENV: "test",
    EMAIL_MODE: "mailpit",
    EMAIL_FROM: senderAddress,
    EMAIL_CONTACT_ADMIN_TO: contactAdmin,
    EMAIL_CAREER_ADMIN_TO: careerAdmin,
    SMTP_PORT: process.env.MAILPIT_SMTP_PORT ?? "1025",
  });
  const delivery = new EmailDelivery(config);
  const port = z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .parse(process.env.MAILPIT_UI_PORT ?? "8025");
  const base = `http://127.0.0.1:${port}`;
  async function search(recipient: string) {
    const response = await fetch(
      `${base}/api/v1/search?${new URLSearchParams({ query: `to:${recipient}`, limit: "50" })}`,
      { signal: AbortSignal.timeout(5000), redirect: "error" },
    );
    assert.ok(response.ok);
    return listSchema
      .parse(await response.json())
      .messages.filter(
        (m) =>
          m.From.Address === senderAddress && m.To.length === 1 && m.To[0]?.Address === recipient,
      );
  }
  const name = `email-smoke-${token}`;
  let queue: ReturnType<typeof createEmailQueue> | undefined;
  let worker: ReturnType<typeof createEmailWorker> | undefined;
  let jobId: string | undefined;
  const contactInput = {
    fullName: "Synthetic inquiry",
    email: contactAddress,
    phone: null,
    locale: "tr" as const,
    privacyNoticeVersion: "contact-smoke-v1",
    privacyNoticeAcknowledged: true as const,
    subject: "Synthetic subject",
    message: "Synthetic message",
  };
  try {
    await connectDatabase();
    const app = createApp();
    const content = {
      title: "Synthetic job",
      slug: `email-${token}`,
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
        translations: { create: { ...content, slug: `tr-email-${token}`, locale: "tr" } },
      },
    });
    jobId = job.id;
    const a = await request(app).post("/api/v1/public/contact").send(contactInput);
    assert.equal(a.status, 201);
    const b = await request(app)
      .post("/api/v1/public/job-applications")
      .send({
        jobId,
        fullName: "Synthetic applicant",
        email: careerAddress,
        locale: "en",
        privacyNoticeVersion: "career-smoke-v1",
        privacyNoticeAcknowledged: true,
        cvBase64: Buffer.from("%PDF-1.7\nsynthetic\n%%EOF\n").toString("base64"),
      });
    assert.equal(b.status, 201);
    const contact = await prisma.contactSubmission.findFirstOrThrow({
      where: { email: contactAddress },
      include: { emailOutbox: true },
    });
    const application = await prisma.jobApplication.findFirstOrThrow({
      where: { jobId },
      include: { emailOutbox: true, document: true },
    });
    assert.ok(application.document);
    assert.equal(contact.emailOutbox.length, 2);
    assert.equal(application.emailOutbox.length, 2);
    const ids = [...contact.emailOutbox, ...application.emailOutbox].map((r) => r.id);
    assert.equal(
      await prisma.emailOutbox.count({ where: { id: { in: ids }, status: "PENDING" } }),
      4,
    );
    check("public submissions commit owner and outbox without an SMTP worker");
    await assert.rejects(
      prisma.$transaction(async (tx) => {
        const r = await tx.contactSubmission.create({
          data: {
            fullName: "Synthetic rollback",
            email: retryAddress,
            locale: "en",
            privacyNoticeVersion: "v1",
            subject: "Fixture",
            message: "Fixture",
          },
        });
        await createEmailOutbox(tx, { contactId: r.id }, "en", policy);
        await createEmailOutbox(tx, { contactId: r.id }, "en", policy);
      }),
    );
    assert.equal(await prisma.contactSubmission.count({ where: { email: retryAddress } }), 0);
    check("outbox uniqueness failure rolls back owner and notifications");
    queue = createEmailQueue(env.REDIS_URL, name);
    await queue.waitUntilReady();
    await dispatchDueEmails(prisma, queue, ids);
    assert.equal(await queue.getWaitingCount(), 4);
    // Simulate lost Redis jobs before a worker starts, only this unique queue.
    await queue.obliterate({ force: true });
    await queue.close();
    queue = createEmailQueue(env.REDIS_URL, name);
    await queue.waitUntilReady();
    await dispatchDueEmails(prisma, queue, ids);
    await dispatchDueEmails(prisma, queue, ids);
    assert.equal(await queue.getWaitingCount(), 4);
    worker = createEmailWorker(env.REDIS_URL, prisma, delivery, policy, name);
    await worker.waitUntilReady();
    for (let i = 0; i < 120; i++) {
      if ((await prisma.emailOutbox.count({ where: { id: { in: ids }, status: "SENT" } })) === 4)
        break;
      await delay(250);
    }
    assert.equal(
      await prisma.emailOutbox.count({
        where: { id: { in: ids }, status: "SENT", attemptCount: 1 },
      }),
      4,
    );
    const expected = [
      renderEmail("CONTACT_ACKNOWLEDGMENT", "tr"),
      renderEmail("APPLICATION_ACKNOWLEDGMENT", "en"),
      renderEmail("CONTACT_ADMIN_NOTIFICATION", "tr"),
      renderEmail("APPLICATION_ADMIN_NOTIFICATION", "en"),
    ];
    for (const [index, address] of addresses.entries()) {
      let messages = await search(address);
      for (let i = 0; i < 20 && messages.length === 0; i++) {
        await delay(250);
        messages = await search(address);
      }
      assert.equal(messages.length, 1);
      assert.equal(messages[0]?.Subject, expected[index]?.subject);
    }
    check("Redis loss recovery, generation deduplication, real Mailpit deliveries");
    // Replaying completed generations cannot send again, even after queue cleanup.
    for (const id of ids)
      await queue.add(
        EMAIL_JOB,
        { id, generation: 0 },
        { jobId: emailJobId({ id, generation: 0 }) },
      );
    for (let i = 0; i < 40; i++) {
      if ((await queue.getWaitingCount()) === 0 && (await queue.getActiveCount()) === 0) break;
      await delay(250);
    }
    assert.equal(await queue.getWaitingCount(), 0);
    assert.equal(await queue.getActiveCount(), 0);
    await worker.close();
    worker = undefined;
    for (const address of addresses) assert.equal((await search(address)).length, 1);
    check("stale generation replay cannot resend accepted notifications");
    await new ContactSubmissionRepository(prisma).create(
      { ...contactInput, email: retryAddress },
      new Date(),
    );
    const retryOwner = await prisma.contactSubmission.findFirstOrThrow({
      where: { email: retryAddress },
      include: { emailOutbox: true },
    });
    const retry = retryOwner.emailOutbox.find((r) => r.kind === "CONTACT_ADMIN_NOTIFICATION");
    const uncertain = retryOwner.emailOutbox.find((r) => r.kind === "CONTACT_ACKNOWLEDGMENT");
    assert.ok(retry && uncertain);
    let sendCalls = 0;
    const transient = {
      send: async () => {
        sendCalls++;
        throw new EmailDeliveryError("EMAIL_SMTP_RETRYABLE");
      },
    };
    for (let i = 0; i < 5; i++) {
      const due = (await dueEmailJobs(prisma, [retry.id]))[0];
      assert.ok(due);
      await Promise.all([
        deliverEmailJob(prisma, due, transient, policy),
        deliverEmailJob(prisma, due, transient, policy),
      ]);
      const state = await prisma.emailOutbox.findUniqueOrThrow({ where: { id: retry.id } });
      assert.equal(sendCalls, i + 1);
      assert.equal(state.attemptCount, i + 1);
      assert.equal(state.status, i === 4 ? "FAILED" : "PENDING");
      if (i < 4) {
        assert.ok(state.nextAttemptAt.getTime() > Date.now());
        assert.equal((await dueEmailJobs(prisma, [retry.id])).length, 0);
        await prisma.emailOutbox.update({
          where: { id: retry.id },
          data: { nextAttemptAt: new Date(0) },
        });
      }
    }
    assert.equal(await retryFailedEmail(prisma, retry.id), true);
    const recovered = (await dueEmailJobs(prisma, [retry.id]))[0];
    assert.ok(recovered);
    assert.ok(recovered.generation > 5);
    check("atomic claims, retry backoff, five-attempt exhaustion and operator recovery");
    const pending = (await dueEmailJobs(prisma, [uncertain.id]))[0];
    assert.ok(pending);
    await deliverEmailJob(
      prisma,
      pending,
      {
        send: async () => {
          throw new EmailDeliveryError("EMAIL_SMTP_UNCONFIRMED");
        },
      },
      policy,
    );
    assert.equal(
      (await prisma.emailOutbox.findUniqueOrThrow({ where: { id: uncertain.id } })).status,
      "UNCERTAIN",
    );
    assert.equal(await retryFailedEmail(prisma, uncertain.id), false);
    await prisma.emailOutbox.update({
      where: { id: retry.id },
      data: {
        status: "PROCESSING",
        generation: { increment: 1 },
        attemptCount: 1,
        leaseUntil: new Date(0),
      },
    });
    assert.equal(await expireEmailLeases(prisma, [retry.id]), 1);
    assert.equal((await dueEmailJobs(prisma, [retry.id, uncertain.id])).length, 0);
    assert.equal(await retryFailedEmail(prisma, retry.id), false);
    check("ambiguous SMTP and expired worker claim never automatically resend");
  } finally {
    try {
      if (worker) await worker.close();
      if (queue) {
        try {
          await queue.obliterate({ force: true });
        } finally {
          await queue.close();
        }
      }
    } finally {
      try {
        if (jobId) {
          const docs = await prisma.jobApplicationDocument.findMany({
            where: { application: { jobId } },
            select: { id: true },
          });
          for (const doc of docs) {
            await deleteCareerCv(doc.id);
            await prisma.jobApplicationDocument.delete({ where: { id: doc.id } });
          }
          await prisma.jobApplication.deleteMany({ where: { jobId } });
          await prisma.jobOpening.deleteMany({ where: { id: jobId } });
        }
        await prisma.contactSubmission.deleteMany({
          where: { email: { in: [contactAddress, retryAddress] } },
        });
      } finally {
        try {
          const ids = (await Promise.all(addresses.map(search))).flat().map((r) => r.ID);
          if (ids.length) {
            const r = await fetch(`${base}/api/v1/messages`, {
              method: "DELETE",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ IDs: ids }),
              signal: AbortSignal.timeout(5000),
              redirect: "error",
            });
            assert.ok(r.ok);
          }
        } finally {
          await disconnectDatabase();
        }
      }
    }
  }
  console.log("[EMAIL_OUTBOX] 6/6 checks passed");
}
void main().catch((error: unknown) => {
  console.error("[EMAIL_OUTBOX] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-email-outbox\.ts:\d+:\d+/)?.[0]
        : undefined,
  });
  process.exitCode = 1;
});
