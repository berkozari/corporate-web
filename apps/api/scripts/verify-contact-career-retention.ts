import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { connectDatabase, disconnectDatabase, prisma } from "../src/lib/prisma.js";
import { env } from "../src/config/env.js";
import { retentionSchema } from "../src/modules/retention/retention-policy.js";
import { runRetention } from "../src/modules/retention/retention.service.js";

const now = new Date();
const old = new Date(now.getTime() - 400 * 86400000);

const policy = retentionSchema.parse({
  CONTACT_CAREER_RETENTION_ENABLED: "true",
  CONTACT_CAREER_RETENTION_DRY_RUN: "false",
});

const ids = {
  expired: randomUUID(),
  active: randomUUID(),
  recent: randomUUID(),
  pending: randomUUID(),
  outside: randomUUID(),
};

const scope = {
  contactIds: [ids.expired, ids.active, ids.recent, ids.pending],
  applicationIds: [],
};

const noStorage = async () => {
  throw new Error("Unexpected storage operation");
};

async function main() {
  const url = new URL(env.DATABASE_URL);

  assert.notEqual(env.NODE_ENV, "production");
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  assert.equal(url.port, "5435");
  assert.ok(["/corporate_web", "/corporate_web_test"].includes(url.pathname));

  await connectDatabase();

  try {
    const base = {
      fullName: "Retention Test",
      email: "retention@example.invalid",
      locale: "en",
      privacyNoticeVersion: "test-v1",
      privacyAcknowledgedAt: old,
      subject: "Retention integration fixture",
      message: "Synthetic test data only",
      createdAt: old,
    };

    await prisma.contactSubmission.createMany({
      data: [
        {
          ...base,
          id: ids.expired,
          status: "RESOLVED",
          updatedAt: old,
        },
        {
          ...base,
          id: ids.active,
          status: "IN_PROGRESS",
          updatedAt: old,
        },
        {
          ...base,
          id: ids.recent,
          status: "RESOLVED",
          updatedAt: now,
        },
        {
          ...base,
          id: ids.pending,
          status: "RESOLVED",
          updatedAt: old,
        },
        {
          ...base,
          id: ids.outside,
          status: "RESOLVED",
          updatedAt: old,
        },
      ],
    });

    await prisma.contactSubmissionNote.create({
      data: {
        submissionId: ids.expired,
        body: "Synthetic retention note",
        createdAt: old,
      },
    });

    await prisma.contactSubmissionEvent.create({
      data: {
        submissionId: ids.expired,
        fromStatus: "IN_PROGRESS",
        toStatus: "RESOLVED",
        version: 1,
        createdAt: old,
      },
    });

    await prisma.emailOutbox.create({
      data: {
        contactId: ids.pending,
        kind: "CONTACT_ACKNOWLEDGMENT",
        locale: "en",
        status: "PENDING",
        createdAt: old,
        updatedAt: old,
        nextAttemptAt: new Date(now.getTime() + 86400000),
      },
    });

    const dry = await runRetention(prisma, policy, false, noStorage, now, scope);

    assert.equal(dry.contacts, 1);
    assert.equal(dry.deletedContacts, 0);
    assert.equal(dry.failures, 0);

    assert.equal(
      await prisma.contactSubmission.count({
        where: { id: { in: Object.values(ids) } },
      }),
      5,
    );

    console.log("[RETENTION_DB] PASS: dry-run");

    const applied = await runRetention(prisma, policy, true, noStorage, now, scope);

    assert.equal(applied.deletedContacts, 1);
    assert.equal(applied.failures, 0);

    assert.equal(
      await prisma.contactSubmission.count({
        where: { id: ids.expired },
      }),
      0,
    );

    console.log("[RETENTION_DB] PASS: expired deletion");

    assert.equal(
      await prisma.contactSubmission.count({
        where: {
          id: {
            in: [ids.active, ids.recent, ids.pending, ids.outside],
          },
        },
      }),
      4,
    );

    console.log("[RETENTION_DB] PASS: protected records");

    assert.equal(
      await prisma.contactSubmissionNote.count({
        where: { submissionId: ids.expired },
      }),
      0,
    );

    assert.equal(
      await prisma.contactSubmissionEvent.count({
        where: { submissionId: ids.expired },
      }),
      0,
    );

    console.log("[RETENTION_DB] PASS: cascade deletion");

    assert.equal(
      await prisma.emailOutbox.count({
        where: {
          contactId: ids.pending,
          status: "PENDING",
        },
      }),
      1,
    );

    console.log("[RETENTION_DB] PASS: outbox protection");

    const repeated = await runRetention(prisma, policy, true, noStorage, now, scope);

    assert.equal(repeated.deletedContacts, 0);
    assert.equal(repeated.failures, 0);

    console.log("[RETENTION_DB] PASS: idempotency");
    console.log("[RETENTION_DB] PASS: 6/6 checks");
  } finally {
    await prisma.contactSubmission.deleteMany({
      where: { id: { in: Object.values(ids) } },
    });
    console.log("[RETENTION_DB] Fixture cleanup complete");
  }
}

void main()
  .catch((error: unknown) => {
    console.error("[RETENTION_DB] FAIL", error instanceof Error ? error.name : "UnknownError");
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
