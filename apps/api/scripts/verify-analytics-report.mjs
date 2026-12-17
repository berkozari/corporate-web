import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { env } from "../src/config/env.js";
const url = new URL(env.DATABASE_URL);
assert.notEqual(env.NODE_ENV, "production");
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
assert.equal(url.port, "5435");
assert.ok(["/corporate_web", "/corporate_web_test"].includes(url.pathname));
const { prisma } = await import("../src/lib/prisma.js");
const { readAnalyticsReport } = await import("../src/modules/analytics/analytics-report.js");
const rollback = new Error("ROLLBACK_REPORT_FIXTURES");
const id = randomUUID();
const query = { from: "2090-01-01", to: "2090-01-02", locale: "en" };
try {
  await assert.rejects(
    prisma.$transaction(
      async (tx) => {
        const before = await readAnalyticsReport(tx, query);
        const contentId = randomUUID();
        await tx.analyticsEvent.createMany({
          data: [
            {
              id,
              kind: "PAGE_VIEW",
              locale: "en",
              pageCategory: "HOME",
              referrer: "DIRECT",
              occurredAt: new Date("2090-01-01T00:00:00Z"),
            },
            {
              kind: "PAGE_VIEW",
              locale: "en",
              pageCategory: "CMS_PAGE",
              referrer: "INTERNAL",
              contentId,
              occurredAt: new Date("2090-01-02T23:59:59.999Z"),
            },
            {
              kind: "PAGE_VIEW",
              locale: "tr",
              pageCategory: "HOME",
              referrer: "DIRECT",
              occurredAt: new Date("2090-01-02T01:00:00Z"),
            },
            {
              kind: "PAGE_VIEW",
              locale: "en",
              pageCategory: "HOME",
              referrer: "DIRECT",
              occurredAt: new Date("2090-01-03T00:00:00Z"),
            },
            {
              kind: "CONTACT_SUBMITTED",
              locale: "en",
              pageCategory: "CONTACT",
              occurredAt: new Date("2090-01-02T01:00:00Z"),
            },
            { kind: "PAGE_VIEW", locale: "en", occurredAt: new Date("2090-01-01T00:00:00Z") },
          ],
        });
        const after = await readAnalyticsReport(tx, query);
        assert.equal(after.telemetry.pageViews, before.telemetry.pageViews + 2);
        assert.equal(after.telemetry.contactEvents, before.telemetry.contactEvents + 1);
        assert.equal(after.daily[0].pageViews, before.daily[0].pageViews + 1);
        assert.equal(after.daily[1].pageViews, before.daily[1].pageViews + 1);
        assert.deepEqual(after.retainedSubmissions, before.retainedSubmissions);
        assert.equal(
          after.referrers.find((x) => x.referrer === "INTERNAL").views,
          before.referrers.find((x) => x.referrer === "INTERNAL").views + 1,
        );
        throw rollback;
      },
      { isolationLevel: "RepeatableRead", timeout: 15000 },
    ),
    (error) => error === rollback,
  );
  assert.equal(await prisma.analyticsEvent.count({ where: { id } }), 0);
  console.log(
    "[ANALYTICS_REPORT_DB] PASS: UTC boundaries, locale, legacy exclusion, conversion counts, retained counts and rollback",
  );
} finally {
  await prisma.$disconnect();
}
