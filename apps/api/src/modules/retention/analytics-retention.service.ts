import type { Prisma } from "../../generated/prisma/client.js";
import {
  analyticsRetentionCutoff,
  type AnalyticsRetentionPolicy,
} from "./analytics-retention-policy.js";

type FixtureScope = { analyticsIds: string[]; auditIds: string[] };

// One bounded batch per table. The optional scope is used only by the rollback-only smoke test.
export async function runAnalyticsRetention(
  tx: Prisma.TransactionClient,
  policy: AnalyticsRetentionPolicy,
  now: Date,
  apply: boolean,
  fixtureScope?: FixtureScope,
) {
  const analyticsCutoff = analyticsRetentionCutoff(now, policy.ANALYTICS_RETENTION_DAYS);
  const auditCutoff = analyticsRetentionCutoff(now, policy.AUDIT_RETENTION_DAYS);
  const limit = policy.ANALYTICS_RETENTION_BATCH_SIZE;
  if (
    apply &&
    (policy.ANALYTICS_RETENTION_ENABLED !== "true" ||
      policy.ANALYTICS_RETENTION_DRY_RUN !== "false")
  ) {
    throw new Error("Analytics retention apply disabled");
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error("Invalid batch limit");
  if (apply) {
    const rows = await tx.$queryRaw<
      Array<{ locked: boolean }>
    >`SELECT pg_try_advisory_xact_lock(15015, 10) AS locked`;
    if (!rows[0]?.locked) throw new Error("Analytics retention already running");
  }
  const analyticsWhere: Prisma.AnalyticsEventWhereInput = {
    occurredAt: { lt: analyticsCutoff },
    ...(fixtureScope ? { id: { in: fixtureScope.analyticsIds } } : {}),
  };
  const auditWhere: Prisma.AuditLogWhereInput = {
    occurredAt: { lt: auditCutoff },
    ...(fixtureScope ? { id: { in: fixtureScope.auditIds } } : {}),
  };
  const analyticsEligible = await tx.analyticsEvent.count({ where: analyticsWhere });
  const auditEligible = await tx.auditLog.count({ where: auditWhere });
  let analyticsDeleted = 0;
  let auditDeleted = 0;
  if (apply) {
    const events = await tx.analyticsEvent.findMany({
      where: analyticsWhere,
      select: { id: true },
      orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
      take: limit,
    });
    const audits = await tx.auditLog.findMany({
      where: auditWhere,
      select: { id: true },
      orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
      take: limit,
    });
    analyticsDeleted = (
      await tx.analyticsEvent.deleteMany({
        where: { AND: [analyticsWhere, { id: { in: events.map((row) => row.id) } }] },
      })
    ).count;
    auditDeleted = (
      await tx.auditLog.deleteMany({
        where: { AND: [auditWhere, { id: { in: audits.map((row) => row.id) } }] },
      })
    ).count;
  }
  return {
    mode: apply ? "APPLY" : "DRY_RUN",
    batchSize: limit,
    analytics: {
      cutoff: analyticsCutoff.toISOString(),
      eligible: analyticsEligible,
      deleted: analyticsDeleted,
      remaining: analyticsEligible - analyticsDeleted,
    },
    audit: {
      cutoff: auditCutoff.toISOString(),
      eligible: auditEligible,
      deleted: auditDeleted,
      remaining: auditEligible - auditDeleted,
    },
  };
}
