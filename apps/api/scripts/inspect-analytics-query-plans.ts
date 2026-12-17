import assert from "node:assert/strict";
import { env } from "../src/config/env.js";
import { assertLocalAnalyticsRetention } from "../src/modules/retention/analytics-retention-policy.js";
import { Prisma } from "../src/generated/prisma/client.js";
import { analyticsReportStatements } from "../src/modules/analytics/analytics-report.js";
assertLocalAnalyticsRetention(env.DATABASE_URL, env.NODE_ENV);
const { prisma } = await import("../src/lib/prisma.js");
const to = new Date().toISOString().slice(0, 10);
const from = new Date(Date.parse(to) - 29 * 86400000).toISOString().slice(0, 10);
function canonical(rows: unknown[]) {
  return rows
    .map((row) =>
      JSON.stringify(row, (_key, value: unknown) =>
        typeof value === "bigint" ? value.toString() : value,
      ),
    )
    .sort();
}
type Plan = {
  "Node Type": string;
  "Index Name"?: string;
  "Actual Rows"?: number;
  "Shared Hit Blocks"?: number;
  "Shared Read Blocks"?: number;
  Plans?: Plan[];
};
function indexes(plan: Plan): string[] {
  return [
    ...(plan["Index Name"] ? [plan["Index Name"]] : []),
    ...(plan.Plans ?? []).flatMap(indexes),
  ];
}
try {
  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      await tx.$executeRaw`SET LOCAL statement_timeout = '5s'`;
      for (const locale of [undefined, "en", "tr"] as const) {
        const query = { from, to, ...(locale ? { locale } : {}) };
        const legacy = analyticsReportStatements(query, true);
        const current = analyticsReportStatements(query);
        for (const name of ["groups", "top"] as const) {
          assert.deepEqual(
            canonical(await tx.$queryRaw<unknown[]>(legacy[name])),
            canonical(await tx.$queryRaw<unknown[]>(current[name])),
          );
          for (const [variant, sql] of [
            ["legacy", legacy[name]],
            ["current", current[name]],
          ] as const) {
            const rows = await tx.$queryRaw<
              {
                "QUERY PLAN": { Plan: Plan; "Planning Time": number; "Execution Time": number }[];
              }[]
            >(Prisma.sql`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`);
            const entry = rows[0]?.["QUERY PLAN"]?.[0];
            assert.ok(entry);
            console.log(
              "[ANALYTICS_QUERY_PLAN]",
              JSON.stringify({
                locale: locale ?? "all",
                query: name,
                variant,
                rows: entry.Plan["Actual Rows"],
                planningMs: entry["Planning Time"],
                executionMs: entry["Execution Time"],
                sharedHits: entry.Plan["Shared Hit Blocks"] ?? 0,
                sharedReads: entry.Plan["Shared Read Blocks"] ?? 0,
                indexes: indexes(entry.Plan),
              }),
            );
          }
        }
      }
    },
    { isolationLevel: "RepeatableRead", timeout: 90000 },
  );
  console.log(
    "[ANALYTICS_QUERY_PLAN] PASS: result parity, read-only plans; timings are observations, not a speed threshold",
  );
} finally {
  await prisma.$disconnect();
}
