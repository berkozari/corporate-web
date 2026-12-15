import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Worker, UnrecoverableError } from "bullmq";
import request from "supertest";
import {
  publicationExecutionResponseSchema,
  publicationJobSchema,
  revisionResponseSchema,
  type PublicationJob,
} from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";
import { redisConnection } from "../src/modules/media/media-job.js";
import { RevisionService } from "../src/modules/publishing/revision.service.js";
import {
  createPublicationQueue,
  createPublicationWorker,
  dispatchScheduledRevisions,
} from "../src/modules/publishing/publication-queue.js";
import { publicationJobId, PUBLICATION_JOB } from "../src/modules/publishing/publication-job.js";
import {
  reservePublicationAttempt,
  recordPublicationFailure,
  runPublicationAttempt,
} from "../src/modules/publishing/publication-execution.js";
import { claimPublicationOutbox } from "../src/modules/publishing/publication-outbox.js";

let passed = 0;
function check(label: string) {
  console.log(`[REVISION_RECOVERY] PASS ${++passed}: ${label}`);
}
async function eventually(predicate: () => Promise<boolean>, timeout = 35000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await predicate()) return;
    await delay(200);
  }
  assert.ok(await predicate(), "Timed out waiting for fixture state");
}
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
    "Use isolated runner",
  );
  const users: string[] = [],
    pages: string[] = [];
  const name = `publication-recovery-${randomUUID()}`;
  let queue: ReturnType<typeof createPublicationQueue> | undefined;
  let worker: ReturnType<typeof createPublicationWorker> | undefined;
  let brokenWorker: Worker | undefined;
  try {
    await connectDatabase();
    const passwordHash = await hashPassword(randomUUID());
    async function user(role: "ADMIN" | "EDITOR") {
      const u = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          displayName: "Recovery smoke",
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
      editor = await user("EDITOR"),
      recoveryAdmin = await user("ADMIN");
    const service = new RevisionService(prisma),
      app = createApp();
    const version = (row: { id: string; lockVersion: number }) => ({
      revisionId: row.id,
      expectedVersion: row.lockVersion,
    });
    const input = (row: { id: string; lockVersion: number }, ms: number) => ({
      ...version(row),
      scheduledAt: new Date(Date.now() + ms).toISOString(),
    });
    async function fixture(ms = 3000) {
      const slug = `recovery-smoke-${randomUUID()}`;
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
          title: "Canli Turkce",
          slug: `${slug}-tr`,
          body: "Orijinal",
        },
      });
      const draft = await service.create(page.id, admin.id);
      const changed = await service.replace(page.id, {
        ...version(draft),
        snapshot: {
          ...draft.snapshot,
          page: { ...draft.snapshot.page, title: "Recovered English" },
        },
      });
      const review = await service.transition(
        page.id,
        { ...version(changed), action: "SUBMIT_FOR_REVIEW" },
        admin.id,
      );
      const ready = await service.transition(
        page.id,
        { ...version(review), action: "APPROVE" },
        admin.id,
      );
      const scheduled = await service.schedule(page.id, input(ready, ms), admin.id);
      const job: PublicationJob = { pageId: page.id, ...version(scheduled) };
      return { page, scheduled, job, base: `/api/v1/admin/pages/${page.id}/revisions/working` };
    }
    const row = (job: PublicationJob) =>
      prisma.publicationOutbox.findUniqueOrThrow({
        where: {
          revisionId_revisionVersion: {
            revisionId: job.revisionId,
            revisionVersion: job.expectedVersion,
          },
        },
      });
    const future = await fixture(60000);
    assert.equal(await reservePublicationAttempt(future.job), "not-due");
    assert.equal((await row(future.job)).executionAttemptCount, 0);
    assert.equal(
      (
        await request(app)
          .post(`${future.base}/retry-schedule`)
          .set("Authorization", admin.header)
          .send(input(future.scheduled, 60000))
      ).status,
      409,
    );
    await service.cancelSchedule(future.page.id, version(future.scheduled), admin.id);
    check("Early and healthy schedule cannot consume or reset execution budget");

    const f = await fixture();
    await delay(3500);
    // A reserved attempt without an acknowledgement simulates a dead worker.
    assert.equal(await reservePublicationAttempt(f.job), 1);
    assert.equal(await reservePublicationAttempt(f.job), 2);
    const failure = { kind: "TRANSIENT", code: "EXECUTION_FAILED" } as const;
    assert.equal(await recordPublicationFailure(f.job, 1, failure), "stale");
    assert.equal(await service.executeScheduled(f.job, 1), "stale");
    assert.equal(await recordPublicationFailure(f.job, 2, failure), "retry");
    assert.equal((await row(f.job)).executionAttemptCount, 2);
    check("Durable reservation and stale attempt fencing");
    await assert.rejects(
      runPublicationAttempt(f.job, async () => {
        throw new Error("Sensitive injected failure");
      }),
      UnrecoverableError,
    );
    const failed = await row(f.job);
    assert.equal(failed.executionAttemptCount, 3);
    assert.equal(failed.executionFailureKind, "TRANSIENT");
    assert.equal(failed.executionErrorCode, "EXECUTION_FAILED");
    assert.ok(failed.executionBlockedAt);
    assert.equal(await reservePublicationAttempt(f.job), "stale");
    assert.equal(await service.executeScheduled(f.job), "stale");
    assert.equal((await claimPublicationOutbox([f.page.id])).length, 0);
    assert.equal(
      (await prisma.page.findUniqueOrThrow({ where: { id: f.page.id } })).title,
      "Live English",
    );
    check("Exhausted budget blocks execution and dispatch; live content unchanged");

    assert.equal((await request(app).get(`${f.base}/execution`)).status, 401);
    assert.equal(
      (await request(app).get(`${f.base}/execution`).set("Authorization", editor.header)).status,
      403,
    );
    const status = await request(app)
      .get(`${f.base}/execution`)
      .set("Authorization", recoveryAdmin.header);
    assert.equal(status.status, 200);
    const info = publicationExecutionResponseSchema.parse(status.body).data;
    assert.equal(info.executionAttempts, 3);
    assert.ok(info.executionBlockedAt);
    assert.equal(
      (await request(app).post(`${f.base}/retry-schedule`).send(input(f.scheduled, 60000))).status,
      401,
    );
    assert.equal(
      (
        await request(app)
          .post(`${f.base}/retry-schedule`)
          .set("Authorization", editor.header)
          .send(input(f.scheduled, 60000))
      ).status,
      403,
    );
    check("Execution monitoring and retry permission guard");
    const retry = () =>
      request(app)
        .post(`${f.base}/retry-schedule`)
        .set("Authorization", recoveryAdmin.header)
        .send(input(f.scheduled, 7000));
    const results = await Promise.all([retry(), retry()]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    const updated = revisionResponseSchema.parse(results.find((r) => r.status === 200)?.body).data;
    const next: PublicationJob = { pageId: f.page.id, ...version(updated) };
    assert.equal(updated.lockVersion, f.scheduled.lockVersion + 2);
    assert.equal((await row(f.job)).status, "CANCELLED");
    assert.ok((await row(f.job)).executionBlockedAt);
    assert.equal((await row(next)).executionAttemptCount, 0);
    assert.equal(await service.executeScheduled(f.job), "stale");
    assert.notEqual(publicationJobId(next), publicationJobId(f.job));
    check("Concurrent manual recovery creates one new generation and preserves failure history");

    queue = createPublicationQueue(env.REDIS_URL, name);
    await queue.waitUntilReady();
    worker = createPublicationWorker(env.REDIS_URL, name);
    assert.equal((await dispatchScheduledRevisions(queue, [f.page.id])).count, 1);
    await eventually(async () => (await row(next)).status === "COMPLETED");
    assert.equal((await row(next)).executionAttemptCount, 1);
    assert.equal(
      (await prisma.page.findUniqueOrThrow({ where: { id: f.page.id } })).title,
      "Recovered English",
    );
    assert.equal(await service.executeScheduled(next), "stale");
    const events = await prisma.publicationEvent.findMany({
      where: { revisionId: next.revisionId, action: "EXECUTE_SCHEDULE" },
    });
    assert.equal(events.length, 1);
    assert.equal(events[0]?.actorId, recoveryAdmin.id);
    check("Real worker completes recovered generation once with new actor attribution");

    const drift = await fixture();
    await prisma.page.update({ where: { id: drift.page.id }, data: { title: "Source changed" } });
    await dispatchScheduledRevisions(queue, [drift.page.id]);
    await eventually(async () => Boolean((await row(drift.job)).executionBlockedAt));
    assert.equal((await row(drift.job)).executionAttemptCount, 1);
    assert.equal((await row(drift.job)).executionFailureKind, "PERMANENT");
    assert.equal((await row(drift.job)).executionErrorCode, "REVISION_SOURCE_CONFLICT");
    assert.equal(
      (
        await request(app)
          .post(`${drift.base}/retry-schedule`)
          .set("Authorization", admin.header)
          .send(input(drift.scheduled, 60000))
      ).status,
      409,
    );
    assert.equal(
      (await prisma.page.findUniqueOrThrow({ where: { id: drift.page.id } })).title,
      "Source changed",
    );
    await service.cancelSchedule(drift.page.id, version(drift.scheduled), admin.id);
    assert.equal((await row(drift.job)).status, "CANCELLED");
    check(
      "Permanent source conflict blocks after one attempt; unsafe retry rejected; cancellation works",
    );
    await worker.close();
    worker = undefined;

    const transient = await fixture();
    // Real BullMQ retry/backoff with a controlled failure on the first execution.
    brokenWorker = new Worker(
      name,
      async (job) =>
        runPublicationAttempt(publicationJobSchema.parse(job.data), async (data, attempt) => {
          if (attempt === 1) throw new Error("Injected transient failure");
          return service.executeScheduled(data, attempt);
        }),
      { connection: redisConnection(env.REDIS_URL, true) },
    );
    brokenWorker.on("error", () => console.error("[REVISION_RECOVERY] fixture worker error"));
    await dispatchScheduledRevisions(queue, [transient.page.id]);
    await eventually(async () => (await row(transient.job)).status === "COMPLETED");
    const recovered = await row(transient.job);
    assert.equal(recovered.executionAttemptCount, 2);
    assert.equal(recovered.executionBlockedAt, null);
    assert.equal(recovered.executionErrorCode, "EXECUTION_FAILED");
    assert.equal(
      await prisma.publicationEvent.count({
        where: { revisionId: transient.job.revisionId, action: "EXECUTE_SCHEDULE" },
      }),
      1,
    );
    await brokenWorker.close();
    brokenWorker = undefined;
    check("Real BullMQ retry after transient failure completes within durable execution budget");

    const crashed = await fixture();
    await delay(3500);
    for (const expected of [1, 2, 3])
      assert.equal(await reservePublicationAttempt(crashed.job), expected);
    assert.equal(await reservePublicationAttempt(crashed.job), "stale");
    assert.equal((await row(crashed.job)).executionErrorCode, "EXECUTION_BUDGET_EXHAUSTED");
    check("Repeated crashes or Redis job loss cannot reset persisted execution budget");

    const exhausted = await fixture();
    await delay(3500);
    const failedJob = await queue.add(PUBLICATION_JOB, exhausted.job, {
      jobId: publicationJobId(exhausted.job),
      attempts: 1,
    });
    brokenWorker = new Worker(
      name,
      async () => {
        throw new UnrecoverableError("Injected terminal queue failure");
      },
      { connection: redisConnection(env.REDIS_URL, true) },
    );
    brokenWorker.on("error", () => console.error("[REVISION_RECOVERY] fixture worker error"));
    await eventually(async () => (await failedJob.getState()) === "failed");
    await brokenWorker.close();
    brokenWorker = undefined;
    await dispatchScheduledRevisions(queue, [exhausted.page.id]);
    const reconciled = await row(exhausted.job);
    assert.ok(reconciled.executionBlockedAt);
    assert.equal(reconciled.executionErrorCode, "QUEUE_EXECUTION_EXHAUSTED");
    assert.equal(await service.executeScheduled(exhausted.job), "stale");
    check(
      "Terminal queue failure reconciled into PostgreSQL even without processor acknowledgement",
    );
  } finally {
    try {
      if (brokenWorker) await brokenWorker.close();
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
        for (const id of pages)
          await prisma.$transaction(async (tx) => {
            await tx.mediaReference.deleteMany({
              where: { ownerKey: { startsWith: `page:${id}:` } },
            });
            await tx.page.deleteMany({ where: { id } });
          });
        if (users.length) await prisma.user.deleteMany({ where: { id: { in: users } } });
      } finally {
        await disconnectDatabase();
      }
    }
  }
  assert.equal(passed, 10);
  console.log(`[REVISION_RECOVERY] ${passed}/10 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[REVISION_RECOVERY] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    ...(error instanceof assert.AssertionError
      ? { actual: error.actual, expected: error.expected }
      : {}),
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-revision-recovery\.ts:\d+:\d+/)?.[0]
        : undefined,
  });
  process.exitCode = 1;
});
