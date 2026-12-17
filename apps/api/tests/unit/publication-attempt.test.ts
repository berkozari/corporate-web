import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicationJob } from "@corporate-web/contracts";
import { AppError } from "../../src/utils/app-error.js";

const db = vi.hoisted(() => ({ transaction: vi.fn() }));
vi.mock("../../src/lib/prisma.js", () => ({ prisma: { $transaction: db.transaction } }));

import {
  reservePublicationAttempt,
  recordPublicationFailure,
  recordQueueExecutionExhaustion,
  runPublicationAttempt,
} from "../../src/modules/publishing/publication-execution.js";

const job: PublicationJob = {
  pageId: "550e8400-e29b-41d4-a716-446655440000",
  revisionId: "550e8400-e29b-41d4-a716-446655440001",
  expectedVersion: 2,
};
const clock = new Date("2026-12-17T12:00:00Z");
const due = new Date("2026-12-17T11:00:00Z");
const transient = { kind: "TRANSIENT", code: "EXECUTION_FAILED" } as const;

function fixture() {
  const revision = {
    pageId: job.pageId,
    state: "SCHEDULED",
    legacyBaseline: false,
    lockVersion: job.expectedVersion,
    scheduledAt: due,
  };
  const row = {
    id: "fixture-outbox",
    status: "DISPATCHED",
    scheduledAt: due,
    executionBlockedAt: null as Date | null,
    executionAttemptCount: 0,
  };
  const tx = {
    $queryRaw: vi.fn(async (sql: TemplateStringsArray) =>
      sql.join("").includes("clock_timestamp") ? [{ now: clock }] : [{ id: job.pageId }],
    ),
    pageRevision: { findUnique: vi.fn(async () => revision) },
    publicationOutbox: {
      findUniqueOrThrow: vi.fn(async () => row),
      update: vi.fn(async () => ({ executionAttemptCount: ++row.executionAttemptCount })),
    },
  };
  db.transaction.mockImplementation(async (callback: (client: typeof tx) => Promise<unknown>) =>
    callback(tx),
  );
  return { tx, revision, row, update: tx.publicationOutbox.update };
}

beforeEach(() => {
  db.transaction.mockReset();
});

describe("publication attempt persistence", () => {
  it("reserves a due attempt before invoking execution", async () => {
    const f = fixture();
    const execute = vi.fn(async () => {
      expect(f.row.executionAttemptCount).toBe(1);
      return "published" as const;
    });
    expect(await runPublicationAttempt(job, execute)).toBe("published");
    expect(execute).toHaveBeenCalledWith(job, 1);
    expect(f.update).toHaveBeenCalledWith({
      where: { id: f.row.id },
      data: {
        executionAttemptCount: { increment: 1 },
        executionLastAttemptAt: clock,
      },
    });
  });
  it.each(["wrong page", "wrong version", "not scheduled", "legacy", "blocked", "terminal outbox"])(
    "does not execute or mutate a stale generation: %s",
    async (reason) => {
      const f = fixture();
      if (reason === "wrong page") f.revision.pageId = job.revisionId;
      if (reason === "wrong version") f.revision.lockVersion++;
      if (reason === "not scheduled") f.revision.state = "APPROVED";
      if (reason === "legacy") f.revision.legacyBaseline = true;
      if (reason === "blocked") f.row.executionBlockedAt = clock;
      if (reason === "terminal outbox") f.row.status = "COMPLETED";
      const execute = vi.fn(async () => "published" as const);
      expect(await runPublicationAttempt(job, execute)).toBe("stale");
      expect(execute).not.toHaveBeenCalled();
      expect(f.update).not.toHaveBeenCalled();
    },
  );
  it("does not reserve an attempt before the database clock reaches the schedule", async () => {
    const f = fixture();
    f.revision.scheduledAt = f.row.scheduledAt = new Date("2026-12-17T13:00:00Z");
    expect(await reservePublicationAttempt(job)).toBe("not-due");
    expect(f.update).not.toHaveBeenCalled();
  });
  it("blocks an exhausted budget and releases the lease", async () => {
    const f = fixture();
    f.row.executionAttemptCount = 3;
    expect(await reservePublicationAttempt(job)).toBe("stale");
    expect(f.update).toHaveBeenCalledWith({
      where: { id: f.row.id },
      data: {
        executionErrorCode: "EXECUTION_BUDGET_EXHAUSTED",
        executionFailureKind: "TRANSIENT",
        executionBlockedAt: clock,
        leaseToken: null,
        leaseUntil: null,
      },
    });
  });
  it("ignores failure from an obsolete attempt", async () => {
    const f = fixture();
    f.row.executionAttemptCount = 2;
    expect(await recordPublicationFailure(job, 1, transient)).toBe("stale");
    expect(f.update).not.toHaveBeenCalled();
  });
  it("records a sanitized retryable failure", async () => {
    const f = fixture();
    await expect(
      runPublicationAttempt(job, async () => {
        throw new Error("private fixture");
      }),
    ).rejects.toThrow("Publication execution retry required");
    expect(f.update).toHaveBeenLastCalledWith({
      where: { id: f.row.id },
      data: {
        executionErrorCode: "EXECUTION_FAILED",
        executionFailureKind: "TRANSIENT",
      },
    });
  });
  it("blocks a permanent failure without retry", async () => {
    const f = fixture();
    await expect(
      runPublicationAttempt(job, async () => {
        throw new AppError("private fixture", 409, "REVISION_SOURCE_CONFLICT");
      }),
    ).rejects.toMatchObject({ name: "UnrecoverableError" });
    expect(f.update).toHaveBeenLastCalledWith({
      where: { id: f.row.id },
      data: {
        executionErrorCode: "REVISION_SOURCE_CONFLICT",
        executionFailureKind: "PERMANENT",
        executionBlockedAt: clock,
        leaseToken: null,
        leaseUntil: null,
      },
    });
  });
  it("reconciles a terminal queue failure", async () => {
    const f = fixture();
    await recordQueueExecutionExhaustion(job);
    expect(f.update).toHaveBeenCalledWith({
      where: { id: f.row.id },
      data: {
        executionErrorCode: "QUEUE_EXECUTION_EXHAUSTED",
        executionFailureKind: "TRANSIENT",
        executionBlockedAt: clock,
        leaseToken: null,
        leaseUntil: null,
      },
    });
  });
});
