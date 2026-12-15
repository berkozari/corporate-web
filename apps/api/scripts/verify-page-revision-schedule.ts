import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import request from "supertest";
import {
  revisionResponseSchema,
  publicPageResponseSchema,
  type PublicationJob,
} from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";
import { RevisionService } from "../src/modules/publishing/revision.service.js";
import {
  createPublicationQueue,
  createPublicationWorker,
  dispatchScheduledRevisions,
} from "../src/modules/publishing/publication-queue.js";
import { publicationJobId } from "../src/modules/publishing/publication-job.js";
let passed = 0;
function check(label: string) {
  console.log(`[REVISION_SCHEDULE] PASS ${++passed}: ${label}`);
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
  const name = `publication-smoke-${randomUUID()}`;
  let queue: ReturnType<typeof createPublicationQueue> | undefined;
  let worker: ReturnType<typeof createPublicationWorker> | undefined;
  try {
    await connectDatabase();
    const passwordHash = await hashPassword(randomUUID());
    async function user(role: "ADMIN" | "EDITOR") {
      const u = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          displayName: "Schedule smoke",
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
      scheduler = await user("ADMIN");
    const service = new RevisionService(prisma),
      app = createApp();
    async function fixture() {
      const slug = `revision-schedule-${randomUUID()}`;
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
      const updated = await service.replace(page.id, {
        revisionId: draft.id,
        expectedVersion: draft.lockVersion,
        snapshot: {
          ...draft.snapshot,
          page: { ...draft.snapshot.page, title: "Scheduled English" },
          translations: draft.snapshot.translations.map((row) => ({
            ...row,
            title: "Scheduled Turkish",
          })),
        },
      });
      return { page, revision: updated, base: `/api/v1/admin/pages/${page.id}/revisions/working` };
    }
    const version = (row: { id: string; lockVersion: number }) => ({
      revisionId: row.id,
      expectedVersion: row.lockVersion,
    });
    const input = (row: { id: string; lockVersion: number }, ms: number) => ({
      ...version(row),
      scheduledAt: new Date(Date.now() + ms).toISOString(),
    });
    const job = (pageId: string, row: { id: string; lockVersion: number }): PublicationJob => ({
      pageId,
      ...version(row),
    });
    async function approved(pageId: string, revision: { id: string; lockVersion: number }) {
      const review = await service.transition(
        pageId,
        { ...version(revision), action: "SUBMIT_FOR_REVIEW" },
        admin.id,
      );
      return service.transition(pageId, { ...version(review), action: "APPROVE" }, admin.id);
    }
    const publicTitle = async (locale: "en" | "tr", slug: string) => {
      const response = await request(app).get(`/api/v1/public/pages/${locale}/${slug}`);
      assert.equal(response.status, 200);
      return publicPageResponseSchema.parse(response.body).data.title;
    };
    const parse = (response: { status: number; body: unknown }) => {
      assert.equal(response.status, 200);
      return revisionResponseSchema.parse(response.body).data;
    };
    const { page, revision, base } = await fixture();
    const post = (path: string, body: object, header = admin.header) =>
      request(app).post(`${base}/${path}`).set("Authorization", header).send(body);
    assert.equal(
      (await request(app).post(`${base}/schedule`).send(input(revision, 60000))).status,
      401,
    );
    assert.equal((await post("schedule", input(revision, 60000), editor.header)).status, 403);
    assert.equal((await post("schedule", input(revision, 60000))).status, 409);
    const ready = await approved(page.id, revision);
    assert.equal(
      (await post("schedule", { ...version(ready), scheduledAt: "2026-12-15T10:00:00" })).status,
      400,
    );
    assert.equal((await post("schedule", input(ready, -5000))).status, 400);
    assert.equal((await post("schedule", input(ready, 366 * 86400000))).status, 400);
    check("Authentication, approval, explicit timezone and scheduling horizon");
    const firstTime = input(ready, 60000);
    const scheduled = parse(await post("schedule", firstTime));
    assert.equal(scheduled.state, "SCHEDULED");
    assert.equal(scheduled.scheduledAt, firstTime.scheduledAt);
    assert.equal(scheduled.lockVersion, ready.lockVersion + 1);
    const oldJob = job(page.id, scheduled);
    assert.equal(await service.executeScheduled(oldJob), "not-due");
    assert.equal((await post("publish", version(scheduled))).status, 409);
    assert.equal((await post("schedule", input(scheduled, 60000))).status, 409);
    assert.equal(await publicTitle("en", page.slug), "Live English");
    check("Schedule is durable; no early publication or direct bypass");
    queue = createPublicationQueue(env.REDIS_URL, name);
    await queue.waitUntilReady();
    assert.equal((await dispatchScheduledRevisions(queue, [page.id])).count, 1);
    assert.equal((await dispatchScheduledRevisions(queue, [page.id])).count, 0);
    assert.equal(await queue.getDelayedCount(), 1);
    assert.equal(await (await queue.getJob(publicationJobId(oldJob)))?.getState(), "delayed");
    check("Version-specific delayed job and repeated dispatch deduplication");
    assert.equal((await post("cancel-schedule", version(ready))).status, 409);
    const cancelled = parse(await post("cancel-schedule", version(scheduled)));
    assert.equal(cancelled.state, "APPROVED");
    assert.equal(cancelled.scheduledAt, null);
    assert.equal(await service.executeScheduled(oldJob), "stale");
    check("Cancellation is atomic and invalidates old job generation");
    const rescheduled = parse(await post("schedule", input(cancelled, 7000)));
    assert.notEqual(publicationJobId(job(page.id, rescheduled)), publicationJobId(oldJob));
    assert.equal(await service.executeScheduled(oldJob), "stale");
    assert.equal((await dispatchScheduledRevisions(queue, [page.id])).count, 1);
    assert.equal(await queue.getDelayedCount(), 2);
    worker = createPublicationWorker(env.REDIS_URL, name);
    const deadline = Date.now() + 35000;
    let row = await prisma.pageRevision.findUniqueOrThrow({ where: { id: rescheduled.id } });
    while (row.state !== "PUBLISHED" && Date.now() < deadline) {
      await delay(250);
      row = await prisma.pageRevision.findUniqueOrThrow({ where: { id: rescheduled.id } });
    }
    assert.equal(row.state, "PUBLISHED");
    assert.equal(row.scheduledAt, null);
    assert.ok(
      row.publishedAt &&
        rescheduled.scheduledAt &&
        row.publishedAt >= new Date(rescheduled.scheduledAt),
    );
    assert.equal(await publicTitle("en", page.slug), "Scheduled English");
    assert.equal(await publicTitle("tr", `${page.slug}-tr`), "Scheduled Turkish");
    check("Actual BullMQ worker publishes at or after due time in both locales");
    assert.equal(await service.executeScheduled(job(page.id, rescheduled)), "stale");
    const events = await prisma.publicationEvent.findMany({
      where: { revisionId: rescheduled.id },
      orderBy: { revisionVersion: "asc" },
    });
    assert.deepEqual(
      events.map((event) => event.action),
      [
        "SUBMIT_FOR_REVIEW",
        "APPROVE",
        "SCHEDULE",
        "CANCEL_SCHEDULE",
        "SCHEDULE",
        "EXECUTE_SCHEDULE",
      ],
    );
    assert.equal(events.at(-1)?.actorId, admin.id);
    assert.equal(events.at(-1)?.revisionVersion, rescheduled.lockVersion + 1);
    check("Replay cannot republish; exact event order and actor attribution");
    const second = await fixture();
    const secondReady = await approved(second.page.id, second.revision);
    const inactive = await service.schedule(second.page.id, input(secondReady, 4000), scheduler.id);
    await prisma.user.update({ where: { id: scheduler.id }, data: { isActive: false } });
    const third = await fixture();
    const thirdReady = await approved(third.page.id, third.revision);
    const drift = await service.schedule(third.page.id, input(thirdReady, 4000), admin.id);
    await prisma.page.update({ where: { id: third.page.id }, data: { title: "Legacy changed" } });
    await delay(4500);
    console.log("[SCHEDULE_DIAGNOSTIC]", {
      revision: await prisma.pageRevision.findUnique({
        where: { id: inactive.id },
        select: {
          state: true,
          lockVersion: true,
          scheduledAt: true,
        },
      }),
      outbox: await prisma.publicationOutbox.findUnique({
        where: {
          revisionId_revisionVersion: {
            revisionId: inactive.id,
            revisionVersion: inactive.lockVersion,
          },
        },
        select: {
          status: true,
          executionAttemptCount: true,
          executionBlockedAt: true,
          executionErrorCode: true,
          executionFailureKind: true,
        },
      }),
      clock: await prisma.$queryRaw`SELECT clock_timestamp() AS now`,
    });
    await assert.rejects(service.executeScheduled(job(second.page.id, inactive)), {
      code: "REVISION_SCHEDULER_UNAVAILABLE",
    });
    assert.equal(
      (await prisma.pageRevision.findUniqueOrThrow({ where: { id: inactive.id } })).state,
      "SCHEDULED",
    );
    assert.equal(await publicTitle("en", second.page.slug), "Live English");
    check("Inactive scheduler cannot publish; schedule stays intact");
    await assert.rejects(service.executeScheduled(job(third.page.id, drift)), {
      code: "REVISION_SOURCE_CONFLICT",
    });
    assert.equal(
      (await prisma.pageRevision.findUniqueOrThrow({ where: { id: drift.id } })).state,
      "SCHEDULED",
    );
    assert.equal(await publicTitle("en", third.page.slug), "Legacy changed");
    assert.equal(
      await prisma.publicationEvent.count({
        where: { revisionId: drift.id, action: "EXECUTE_SCHEDULE" },
      }),
      0,
    );
    check("Source drift rolls back scheduled publication");
    const fourth = await fixture();
    const fourthReady = await approved(fourth.page.id, fourth.revision);
    const race = await service.schedule(fourth.page.id, input(fourthReady, 4000), admin.id);
    await delay(4500);
    const results = await Promise.allSettled([
      service.executeScheduled(job(fourth.page.id, race)),
      service.cancelSchedule(fourth.page.id, version(race), admin.id),
    ]);
    const final = await prisma.pageRevision.findUniqueOrThrow({ where: { id: race.id } });
    assert.ok(final.state === "PUBLISHED" || final.state === "APPROVED");
    assert.equal(
      await prisma.publicationEvent.count({
        where: { revisionId: race.id, action: { in: ["EXECUTE_SCHEDULE", "CANCEL_SCHEDULE"] } },
      }),
      1,
    );
    assert.equal(final.scheduledAt, null);
    assert.equal(final.lockVersion, race.lockVersion + 1);
    assert.ok(results.some((result) => result.status === "fulfilled"));
    check("Cancel versus execute serialized under Page lock");
    const overdue = await fixture();
    const overdueReady = await approved(overdue.page.id, overdue.revision);
    const due = await service.schedule(overdue.page.id, input(overdueReady, 4000), admin.id);
    await delay(4500);
    // No earlier queue write: a fresh reconciliation must recover this overdue schedule.
    assert.equal((await dispatchScheduledRevisions(queue, [overdue.page.id])).count, 1);
    const recoveredDeadline = Date.now() + 20000;
    let recovered = await prisma.pageRevision.findUniqueOrThrow({ where: { id: due.id } });
    while (recovered.state !== "PUBLISHED" && Date.now() < recoveredDeadline) {
      await delay(250);
      recovered = await prisma.pageRevision.findUniqueOrThrow({ where: { id: due.id } });
    }
    assert.equal(recovered.state, "PUBLISHED");
    check("Overdue database schedule recovered by reconciliation");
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
  console.log(`[REVISION_SCHEDULE] ${passed}/10 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[REVISION_SCHEDULE] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    ...(error instanceof assert.AssertionError
      ? { actual: error.actual, expected: error.expected }
      : {}),
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-revision-schedule\.ts:\d+:\d+/)?.[0]
        : undefined,
  });
  process.exitCode = 1;
});
