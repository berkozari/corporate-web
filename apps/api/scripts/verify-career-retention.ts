import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { GetBucketVersioningCommand, HeadObjectCommand } from "@aws-sdk/client-s3";

import { env } from "../src/config/env.js";
import { parseStorageConfig, assertLocalStorage } from "../src/config/storage.schema.js";

import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";

import { createS3Client } from "../src/lib/storage/s3-storage.js";

import { putCareerCv, deleteCareerCv } from "../src/modules/career/career-cv-storage.js";

import { cvChecksum, cvStorageKey } from "../src/modules/career/career-cv.js";

import { retentionSchema } from "../src/modules/retention/retention-policy.js";

import { runRetention } from "../src/modules/retention/retention.service.js";

const now = new Date();
const old = new Date(now.getTime() - 400 * 86400000);

const policy = retentionSchema.parse({
  CONTACT_CAREER_RETENTION_ENABLED: "true",
  CONTACT_CAREER_RETENTION_DRY_RUN: "false",
});

const jobId = randomUUID();

const ids = {
  expired: randomUUID(),
  active: randomUUID(),
  hired: randomUUID(),
  failure: randomUUID(),
  pending: randomUUID(),
  outside: randomUUID(),
  concurrent: randomUUID(),
};

const documents = {
  expired: randomUUID(),
  failure: randomUUID(),
  active: randomUUID(),
};

const uploaded = new Set<string>();

const bytes = Buffer.from("%PDF-1.4\n%%EOF\n");

async function main() {
  const url = new URL(env.DATABASE_URL);

  assert.notEqual(env.NODE_ENV, "production");

  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));

  assert.equal(url.port, "5435");

  assert.ok(["/corporate_web", "/corporate_web_test"].includes(url.pathname));

  const config = parseStorageConfig();
  assertLocalStorage(config);

  const client = createS3Client(config);

  const exists = async (id: string) => {
    try {
      await client.send(
        new HeadObjectCommand({
          Bucket: config.S3_BUCKET,
          Key: cvStorageKey(id),
        }),
        { abortSignal: AbortSignal.timeout(15000) },
      );
      return true;
    } catch (error: unknown) {
      const response = error as {
        $metadata?: { httpStatusCode?: number };
      };

      if (response.$metadata?.httpStatusCode === 404) {
        return false;
      }

      throw error;
    }
  };

  let jobCreated = false;

  try {
    const versioning = await client.send(
      new GetBucketVersioningCommand({
        Bucket: config.S3_BUCKET,
      }),
      { abortSignal: AbortSignal.timeout(15000) },
    );

    assert.equal(versioning.Status, undefined);

    await connectDatabase();

    await prisma.jobOpening.create({
      data: {
        id: jobId,
        title: "Retention Test Job",
        slug: `retention-test-${jobId}`,
        department: "Engineering",
        location: "Test",
        employmentType: "FULL_TIME",
        workplaceType: "REMOTE",
        status: "DRAFT",
      },
    });

    jobCreated = true;

    const base = {
      jobId,
      fullName: "Synthetic Applicant",
      email: "retention@example.invalid",
      locale: "en",
      privacyNoticeVersion: "test-v1",
      privacyAcknowledgedAt: old,
      createdAt: old,
      updatedAt: old,
    };

    await prisma.jobApplication.createMany({
      data: [
        { ...base, id: ids.expired, status: "REJECTED" },
        { ...base, id: ids.active, status: "INTERVIEW" },
        { ...base, id: ids.hired, status: "HIRED" },
        { ...base, id: ids.failure, status: "WITHDRAWN" },
        { ...base, id: ids.pending, status: "REJECTED" },
        { ...base, id: ids.outside, status: "REJECTED" },
        { ...base, id: ids.concurrent, status: "REJECTED" },
      ],
    });

    for (const name of ["expired", "failure", "active"] as const) {
      const id = documents[name];

      assert.equal(await exists(id), false);

      await putCareerCv(id, bytes);
      uploaded.add(id);

      await prisma.jobApplicationDocument.create({
        data: {
          id,
          applicationId: ids[name],
          storageKey: cvStorageKey(id),
          sizeBytes: bytes.length,
          checksumSha256: cvChecksum(bytes),
          mimeType: "application/pdf",
          status: "QUARANTINED",
          createdAt: old,
          updatedAt: old,
        },
      });
    }

    await prisma.emailOutbox.create({
      data: {
        applicationId: ids.pending,
        kind: "APPLICATION_ACKNOWLEDGMENT",
        locale: "en",
        status: "PENDING",
        createdAt: old,
        updatedAt: old,
        nextAttemptAt: new Date(now.getTime() + 86400000),
      },
    });

    const scope = {
      contactIds: [],
      applicationIds: [ids.expired, ids.active, ids.hired, ids.failure, ids.pending],
    };

    const removeFixture = async (id: string) => {
      assert.ok(uploaded.has(id));
      await deleteCareerCv(id);
    };

    const dry = await runRetention(
      prisma,
      policy,
      false,
      async () => {
        throw new Error("Dry-run attempted deletion");
      },
      now,
      scope,
    );

    assert.equal(dry.applications, 2);
    assert.equal(dry.deletedApplications, 0);
    assert.equal(dry.failures, 0);
    assert.equal(await exists(documents.expired), true);
    assert.equal(await exists(documents.failure), true);

    assert.equal(
      await prisma.jobApplication.count({
        where: { jobId },
      }),
      7,
    );

    console.log("[RETENTION_CV] PASS: dry-run");

    const applied = await runRetention(
      prisma,
      policy,
      true,
      async (id) => {
        if (id === documents.failure) {
          throw new Error("Simulated storage failure");
        }
        await removeFixture(id);
      },
      now,
      scope,
    );

    assert.equal(applied.deletedApplications, 1);
    assert.equal(applied.failures, 1);

    assert.equal(
      await prisma.jobApplication.count({
        where: { id: ids.expired },
      }),
      0,
    );

    assert.equal(
      await prisma.jobApplicationDocument.count({
        where: { id: documents.expired },
      }),
      0,
    );

    assert.equal(await exists(documents.expired), false);

    console.log("[RETENTION_CV] PASS: application and CV deletion");

    assert.equal(
      await prisma.jobApplication.count({
        where: { id: ids.failure },
      }),
      1,
    );

    assert.equal(
      await prisma.jobApplicationDocument.count({
        where: { id: documents.failure },
      }),
      1,
    );

    assert.equal(await exists(documents.failure), true);

    console.log("[RETENTION_CV] PASS: storage failure rollback");

    assert.equal(
      await prisma.jobApplication.count({
        where: {
          id: {
            in: [ids.active, ids.hired, ids.pending, ids.outside, ids.concurrent],
          },
        },
      }),
      5,
    );

    assert.equal(await exists(documents.active), true);

    console.log("[RETENTION_CV] PASS: protected applications");

    assert.equal(
      await prisma.emailOutbox.count({
        where: {
          applicationId: ids.pending,
          status: "PENDING",
        },
      }),
      1,
    );

    console.log("[RETENTION_CV] PASS: pending outbox protection");

    const recovered = await runRetention(prisma, policy, true, removeFixture, now, scope);

    assert.equal(recovered.deletedApplications, 1);
    assert.equal(recovered.failures, 0);
    assert.equal(await exists(documents.failure), false);

    assert.equal(
      await prisma.jobApplication.count({
        where: { id: ids.failure },
      }),
      0,
    );

    console.log("[RETENTION_CV] PASS: recovery");

    const repeated = await runRetention(prisma, policy, true, removeFixture, now, scope);

    assert.equal(repeated.deletedApplications, 0);
    assert.equal(repeated.failures, 0);

    console.log("[RETENTION_CV] PASS: idempotency");

    const concurrentScope = {
      contactIds: [],
      applicationIds: [ids.concurrent],
    };

    const results = await Promise.all([
      runRetention(prisma, policy, true, removeFixture, now, concurrentScope),
      runRetention(prisma, policy, true, removeFixture, now, concurrentScope),
    ]);

    assert.equal(
      results.reduce((total, item) => total + item.deletedApplications, 0),
      1,
    );

    assert.equal(
      results.reduce((total, item) => total + item.failures, 0),
      0,
    );

    assert.equal(
      await prisma.jobApplication.count({
        where: { id: ids.concurrent },
      }),
      0,
    );

    assert.equal(
      await prisma.jobApplication.count({
        where: { id: ids.outside },
      }),
      1,
    );

    console.log("[RETENTION_CV] PASS: concurrency");

    console.log("[RETENTION_CV] PASS: 8/8 checks");
  } finally {
    try {
      for (const id of uploaded) {
        await deleteCareerCv(id);
        assert.equal(await exists(id), false);
      }

      if (jobCreated) {
        await prisma.jobApplicationDocument.deleteMany({
          where: {
            applicationId: { in: Object.values(ids) },
          },
        });

        await prisma.jobApplication.deleteMany({
          where: {
            id: { in: Object.values(ids) },
            jobId,
          },
        });

        await prisma.jobOpening.delete({
          where: { id: jobId },
        });
      }

      console.log("[RETENTION_CV] Fixture cleanup complete");
    } finally {
      client.destroy();
    }
  }
}

void main()
  .catch((error: unknown) => {
    console.error("[RETENTION_CV] FAIL", error instanceof Error ? error.name : "UnknownError");
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
