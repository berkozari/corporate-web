import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "../../src/generated/prisma/client.js";
import { analyticsRetentionSchema } from "../../src/modules/retention/analytics-retention-policy.js";
import { runAnalyticsRetention } from "../../src/modules/retention/analytics-retention.service.js";

const now = new Date("2026-12-17T12:00:00Z");
const defaults = analyticsRetentionSchema.parse({});
const enabled = analyticsRetentionSchema.parse({
  ANALYTICS_RETENTION_ENABLED: "true",
  ANALYTICS_RETENTION_DRY_RUN: "false",
  ANALYTICS_RETENTION_BATCH_SIZE: "2",
});
const eventCutoff = new Date("2026-09-18T12:00:00Z");
const auditCutoff = new Date("2025-12-17T12:00:00Z");

function fixture() {
  const analyticsEvent = {
    count: vi.fn(async () => 5),
    findMany: vi.fn(async () => [{ id: "event-1" }, { id: "event-2" }]),
    deleteMany: vi.fn(async () => ({ count: 2 })),
  };
  const auditLog = {
    count: vi.fn(async () => 3),
    findMany: vi.fn(async () => [{ id: "audit-1" }]),
    deleteMany: vi.fn(async () => ({ count: 1 })),
  };
  const lock = vi.fn(async () => [{ locked: true }]);
  const tx = { analyticsEvent, auditLog, $queryRaw: lock } as unknown as Prisma.TransactionClient;
  return { tx, analyticsEvent, auditLog, lock };
}

function expectNoWrites(f: ReturnType<typeof fixture>) {
  expect(f.analyticsEvent.findMany).not.toHaveBeenCalled();
  expect(f.auditLog.findMany).not.toHaveBeenCalled();
  expect(f.analyticsEvent.deleteMany).not.toHaveBeenCalled();
  expect(f.auditLog.deleteMany).not.toHaveBeenCalled();
}

describe("analytics retention service", () => {
  it("counts eligible records without locks, selection or deletion in dry-run", async () => {
    const f = fixture();
    expect(await runAnalyticsRetention(f.tx, defaults, now, false)).toEqual({
      mode: "DRY_RUN",
      batchSize: 500,
      analytics: { cutoff: eventCutoff.toISOString(), eligible: 5, deleted: 0, remaining: 5 },
      audit: { cutoff: auditCutoff.toISOString(), eligible: 3, deleted: 0, remaining: 3 },
    });
    expect(f.analyticsEvent.count).toHaveBeenCalledWith({
      where: { occurredAt: { lt: eventCutoff } },
    });
    expect(f.auditLog.count).toHaveBeenCalledWith({ where: { occurredAt: { lt: auditCutoff } } });
    expect(f.lock).not.toHaveBeenCalled();
    expectNoWrites(f);
  });

  it.each([defaults, { ...enabled, ANALYTICS_RETENTION_DRY_RUN: "true" as const }])(
    "rejects apply without both explicit policy gates",
    async (policy) => {
      const f = fixture();
      await expect(runAnalyticsRetention(f.tx, policy, now, true)).rejects.toThrow(
        "Analytics retention apply disabled",
      );
      expect(f.lock).not.toHaveBeenCalled();
      expect(f.analyticsEvent.count).not.toHaveBeenCalled();
      expect(f.auditLog.count).not.toHaveBeenCalled();
      expectNoWrites(f);
    },
  );

  it.each([0, 1.5, 1001])(
    "rejects invalid batch limit %s before database access",
    async (limit) => {
      const f = fixture();
      await expect(
        runAnalyticsRetention(
          f.tx,
          { ...enabled, ANALYTICS_RETENTION_BATCH_SIZE: limit },
          now,
          true,
        ),
      ).rejects.toThrow("Invalid batch limit");
      expect(f.lock).not.toHaveBeenCalled();
      expect(f.analyticsEvent.count).not.toHaveBeenCalled();
      expect(f.auditLog.count).not.toHaveBeenCalled();
      expectNoWrites(f);
    },
  );

  it.each([{ rows: [] }, { rows: [{ locked: false }] }])(
    "rejects unavailable transaction lock",
    async ({ rows }) => {
      const f = fixture();
      f.lock.mockResolvedValueOnce(rows);
      await expect(runAnalyticsRetention(f.tx, enabled, now, true)).rejects.toThrow(
        "Analytics retention already running",
      );
      expect(f.analyticsEvent.count).not.toHaveBeenCalled();
      expect(f.auditLog.count).not.toHaveBeenCalled();
      expectNoWrites(f);
    },
  );

  it("keeps fixture scope and cutoff in bounded ordered selection and deletion", async () => {
    const f = fixture();
    const scope = {
      analyticsIds: ["event-1", "event-2", "event-3"],
      auditIds: ["audit-1", "audit-2"],
    };
    const eventWhere = { occurredAt: { lt: eventCutoff }, id: { in: scope.analyticsIds } };
    const auditWhere = { occurredAt: { lt: auditCutoff }, id: { in: scope.auditIds } };
    const selection = {
      select: { id: true },
      orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
      take: 2,
    };
    const report = await runAnalyticsRetention(f.tx, enabled, now, true, scope);
    expect(f.lock).toHaveBeenCalledOnce();
    expect(f.analyticsEvent.count).toHaveBeenCalledWith({ where: eventWhere });
    expect(f.auditLog.count).toHaveBeenCalledWith({ where: auditWhere });
    expect(f.analyticsEvent.findMany).toHaveBeenCalledWith({ ...selection, where: eventWhere });
    expect(f.auditLog.findMany).toHaveBeenCalledWith({ ...selection, where: auditWhere });
    expect(f.analyticsEvent.deleteMany).toHaveBeenCalledWith({
      where: { AND: [eventWhere, { id: { in: ["event-1", "event-2"] } }] },
    });
    expect(f.auditLog.deleteMany).toHaveBeenCalledWith({
      where: { AND: [auditWhere, { id: { in: ["audit-1"] } }] },
    });
    expect(report).toMatchObject({
      mode: "APPLY",
      batchSize: 2,
      analytics: { eligible: 5, deleted: 2, remaining: 3 },
      audit: { eligible: 3, deleted: 1, remaining: 2 },
    });
  });

  it("propagates count failures without attempting deletion", async () => {
    const f = fixture();
    f.auditLog.count.mockRejectedValueOnce(new Error("fixture count failure"));
    await expect(runAnalyticsRetention(f.tx, enabled, now, true)).rejects.toThrow(
      "fixture count failure",
    );
    expectNoWrites(f);
  });

  it("propagates deletion failures to the caller's transaction", async () => {
    const f = fixture();
    f.analyticsEvent.deleteMany.mockRejectedValueOnce(new Error("fixture write failure"));
    await expect(runAnalyticsRetention(f.tx, enabled, now, true)).rejects.toThrow(
      "fixture write failure",
    );
    expect(f.auditLog.deleteMany).not.toHaveBeenCalled();
  });
});
