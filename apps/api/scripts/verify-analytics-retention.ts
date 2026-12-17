import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { env } from "../src/config/env.js";
import {
  analyticsRetentionSchema,
  analyticsRetentionCutoff,
  assertLocalAnalyticsRetention,
} from "../src/modules/retention/analytics-retention-policy.js";
import { runAnalyticsRetention } from "../src/modules/retention/analytics-retention.service.js";

assertLocalAnalyticsRetention(env.DATABASE_URL, env.NODE_ENV);
const { prisma } = await import("../src/lib/prisma.js");
const rollback = new Error("ROLLBACK_RETENTION_FIXTURES");
const policy = analyticsRetentionSchema.parse({
  ANALYTICS_RETENTION_ENABLED: "true",
  ANALYTICS_RETENTION_DRY_RUN: "false",
  ANALYTICS_RETENTION_BATCH_SIZE: "1",
});
const now = new Date("2090-01-01T00:00:00.000Z");
const aCutoff = analyticsRetentionCutoff(now, policy.ANALYTICS_RETENTION_DAYS).getTime();
const lCutoff = analyticsRetentionCutoff(now, policy.AUDIT_RETENTION_DAYS).getTime();
const offsets = [-2000, -1000, 0, 1000];
const analyticsFixtures = offsets.map((offset) => ({ id: randomUUID(), offset }));
const auditFixtures = offsets.map((offset) => ({ id: randomUUID(), offset }));
const analyticsIds = analyticsFixtures.map((row) => row.id);
const auditIds = auditFixtures.map((row) => row.id);
const scope = { analyticsIds, auditIds };
try {
  await assert.rejects(
    prisma.$transaction(
      async (tx) => {
        await tx.analyticsEvent.createMany({
          data: analyticsFixtures.map(({ id, offset }) => ({
            id,
            kind: "PAGE_VIEW",
            locale: "en",
            pageCategory: "HOME",
            referrer: "DIRECT",
            occurredAt: new Date(aCutoff + offset),
          })),
        });
        await tx.auditLog.createMany({
          data: auditFixtures.map(({ id, offset }) => ({
            id,
            requestId: randomUUID(),
            actorId: randomUUID(),
            actorRole: "ADMIN",
            permissions: ["pages:update"],
            method: "PATCH",
            statusCode: 200,
            occurredAt: new Date(lCutoff + offset),
          })),
        });
        const preview = await runAnalyticsRetention(tx, policy, now, false, scope);
        assert.equal(preview.analytics.eligible, 2);
        assert.equal(preview.audit.eligible, 2);
        assert.equal(preview.analytics.deleted + preview.audit.deleted, 0);
        const first = await runAnalyticsRetention(tx, policy, now, true, scope);
        assert.equal(first.analytics.deleted, 1);
        assert.equal(first.audit.deleted, 1);
        assert.equal(first.analytics.remaining, 1);
        assert.equal(first.audit.remaining, 1);
        assert.equal(
          await tx.analyticsEvent.count({ where: { id: { in: analyticsIds.slice(0, 1) } } }),
          0,
        );
        assert.equal(await tx.auditLog.count({ where: { id: { in: auditIds.slice(0, 1) } } }), 0);
        const second = await runAnalyticsRetention(tx, policy, now, true, scope);
        assert.equal(second.analytics.remaining + second.audit.remaining, 0);
        assert.equal(
          await tx.analyticsEvent.count({ where: { id: { in: analyticsIds.slice(2) } } }),
          2,
        );
        assert.equal(await tx.auditLog.count({ where: { id: { in: auditIds.slice(2) } } }), 2);
        const third = await runAnalyticsRetention(tx, policy, now, true, scope);
        assert.equal(third.analytics.deleted + third.audit.deleted, 0);
        throw rollback;
      },
      { isolationLevel: "RepeatableRead", timeout: 30000 },
    ),
    (error) => error === rollback,
  );
  assert.equal(await prisma.analyticsEvent.count({ where: { id: { in: analyticsIds } } }), 0);
  assert.equal(await prisma.auditLog.count({ where: { id: { in: auditIds } } }), 0);
  console.log(
    "[ANALYTICS_RETENTION_DB] PASS: dry-run, separate cutoffs, bounded oldest-first deletion, exact boundary, repeat run and rollback",
  );
} finally {
  await prisma.$disconnect();
}
