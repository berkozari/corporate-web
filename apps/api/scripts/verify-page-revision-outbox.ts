import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { env } from "../src/config/env.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { hashPassword } from "../src/lib/password.js";
import { RevisionService } from "../src/modules/publishing/revision.service.js";
import {
  createPublicationQueue,
  dispatchScheduledRevisions,
} from "../src/modules/publishing/publication-queue.js";
import {
  claimPublicationOutbox,
  acknowledgePublicationOutbox,
  dispatchPublicationOutbox,
} from "../src/modules/publishing/publication-outbox.js";
import { publicationJobId } from "../src/modules/publishing/publication-job.js";
let passed = 0;
function check(label: string) {
  console.log(`[PUBLICATION_OUTBOX] PASS ${++passed}: ${label}`);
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
  const pages: string[] = [];
  let userId: string | undefined;
  let queue: ReturnType<typeof createPublicationQueue> | undefined;
  try {
    await connectDatabase();
    const admin = await prisma.user.create({
      data: {
        email: `${randomUUID()}@example.invalid`,
        displayName: "Outbox smoke",
        passwordHash: await hashPassword(randomUUID()),
        role: "ADMIN",
      },
    });
    userId = admin.id;
    const service = new RevisionService(prisma);
    const version = (row: { id: string; lockVersion: number }) => ({
      revisionId: row.id,
      expectedVersion: row.lockVersion,
    });
    async function fixture() {
      const slug = `outbox-smoke-${randomUUID()}`;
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
      const review = await service.transition(
        page.id,
        { ...version(draft), action: "SUBMIT_FOR_REVIEW" },
        admin.id,
      );
      const ready = await service.transition(
        page.id,
        { ...version(review), action: "APPROVE" },
        admin.id,
      );
      return { page, ready };
    }
    const schedule = (f: Awaited<ReturnType<typeof fixture>>, ms = 120000) =>
      service.schedule(
        f.page.id,
        { ...version(f.ready), scheduledAt: new Date(Date.now() + ms).toISOString() },
        admin.id,
      );
    const row = (revisionId: string, revisionVersion: number) =>
      prisma.publicationOutbox.findUniqueOrThrow({
        where: { revisionId_revisionVersion: { revisionId, revisionVersion } },
      });
    const f = await fixture();
    // Force the outbox insert to fail after the revision and event writes.
    const collision = await prisma.publicationOutbox.create({
      data: {
        revisionId: f.ready.id,
        revisionVersion: f.ready.lockVersion + 1,
        scheduledAt: new Date(Date.now() + 120000),
      },
    });
    await assert.rejects(schedule(f));
    assert.equal(
      (await prisma.pageRevision.findUniqueOrThrow({ where: { id: f.ready.id } })).state,
      "APPROVED",
    );
    assert.equal(
      await prisma.publicationEvent.count({
        where: { revisionId: f.ready.id, action: "SCHEDULE" },
      }),
      0,
    );
    await prisma.publicationOutbox.delete({ where: { id: collision.id } });
    const scheduled = await schedule(f);
    const initial = await row(scheduled.id, scheduled.lockVersion);
    assert.equal(initial.status, "PENDING");
    assert.equal(initial.scheduledAt.toISOString(), scheduled.scheduledAt);
    check("Schedule, event and outbox insert commit or roll back together");
    const [a, b] = await Promise.all([
      claimPublicationOutbox([f.page.id]),
      claimPublicationOutbox([f.page.id]),
    ]);
    assert.equal(a.length + b.length, 1);
    const claim = [...a, ...b][0];
    assert.ok(claim);
    assert.equal((await row(scheduled.id, scheduled.lockVersion)).attemptCount, 1);
    check("Concurrent claims cannot hold the same generation");
    await prisma.publicationOutbox.update({
      where: { id: initial.id },
      data: { leaseUntil: new Date(Date.now() - 1000) },
    });
    const [reclaimed] = await claimPublicationOutbox([f.page.id]);
    assert.ok(reclaimed);
    assert.notEqual(reclaimed.leaseToken, claim.leaseToken);
    assert.equal(await acknowledgePublicationOutbox(claim, true), false);
    assert.equal(await acknowledgePublicationOutbox(reclaimed, false), true);
    const failed = await row(scheduled.id, scheduled.lockVersion);
    assert.equal(failed.status, "PENDING");
    assert.equal(failed.failureCount, 1);
    assert.equal(failed.lastErrorCode, "QUEUE_DISPATCH_FAILED");
    assert.equal((await claimPublicationOutbox([f.page.id])).length, 0);
    check("Expired lease is recovered and old acknowledgement fenced");
    await prisma.publicationOutbox.update({
      where: { id: initial.id },
      data: { nextAttemptAt: new Date(Date.now() - 1000) },
    });
    const failure = await dispatchPublicationOutbox(async () => {
      throw new Error("Injected queue failure");
    }, [f.page.id]);
    assert.equal(failure.failed, 1);
    assert.equal((await row(scheduled.id, scheduled.lockVersion)).failureCount, 2);
    check("Dispatch failure persists retry metadata without losing schedule");
    queue = createPublicationQueue(env.REDIS_URL, `outbox-smoke-${randomUUID()}`);
    await queue.waitUntilReady();
    await prisma.publicationOutbox.update({
      where: { id: initial.id },
      data: { nextAttemptAt: new Date(Date.now() - 1000) },
    });
    const [beforeCrash] = await claimPublicationOutbox([f.page.id]);
    assert.ok(beforeCrash);
    const job = { pageId: f.page.id, ...version(scheduled) };
    const jobId = publicationJobId(job);
    // Simulate a crash between Redis add and database acknowledgement.
    await queue.add("publish-revision", job, { jobId, delay: 120000 });
    await prisma.publicationOutbox.update({
      where: { id: initial.id },
      data: { leaseUntil: new Date(Date.now() - 1000) },
    });
    assert.equal((await dispatchScheduledRevisions(queue, [f.page.id])).dispatched, 1);
    assert.equal(await queue.getDelayedCount(), 1);
    assert.equal((await row(scheduled.id, scheduled.lockVersion)).status, "DISPATCHED");
    check("Crash after Redis add: same deterministic job is deduplicated");
    const queued = await queue.getJob(jobId);
    assert.ok(queued);
    await queued.remove();
    await prisma.publicationOutbox.update({
      where: { id: initial.id },
      data: { nextAttemptAt: new Date(Date.now() - 1000) },
    });
    assert.equal((await dispatchScheduledRevisions(queue, [f.page.id])).dispatched, 1);
    assert.ok(await queue.getJob(jobId));
    check("Dispatched record reconciles a missing Redis job");
    await prisma.publicationOutbox.update({
      where: { id: initial.id },
      data: { nextAttemptAt: new Date(Date.now() - 1000) },
    });
    const [cancelClaim] = await claimPublicationOutbox([f.page.id]);
    assert.ok(cancelClaim);
    await service.cancelSchedule(f.page.id, version(scheduled), admin.id);
    assert.equal(await acknowledgePublicationOutbox(cancelClaim, true), false);
    assert.equal((await row(scheduled.id, scheduled.lockVersion)).status, "CANCELLED");
    assert.equal(await service.executeScheduled(job), "stale");
    check("Cancellation invalidates leases and old jobs");
    const second = await fixture();
    const due = await schedule(second, 2000);
    // Wait using DB time for the actual due date, with a bounded deadline.
    const deadline = Date.now() + 10000;
    let result = await service.executeScheduled({ pageId: second.page.id, ...version(due) });
    while (result === "not-due" && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      result = await service.executeScheduled({ pageId: second.page.id, ...version(due) });
    }
    assert.equal(result, "published");
    assert.equal((await row(due.id, due.lockVersion)).status, "COMPLETED");
    assert.equal((await claimPublicationOutbox([second.page.id])).length, 0);
    check("Publication and outbox completion commit atomically");
  } finally {
    try {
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
        if (userId) await prisma.user.deleteMany({ where: { id: userId } });
      } finally {
        await disconnectDatabase();
      }
    }
  }
  assert.equal(passed, 8);
  console.log(`[PUBLICATION_OUTBOX] ${passed}/8 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[PUBLICATION_OUTBOX] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-revision-outbox\.ts:\d+:\d+/)?.[0]
        : undefined,
  });
  process.exitCode = 1;
});
