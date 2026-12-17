import { describe, expect, it } from "vitest";
import {
  assembleAnalyticsReport,
  reportBounds,
  type GroupRow,
} from "../../src/modules/analytics/analytics-report.js";
const query = { from: "2026-12-15", to: "2026-12-17" };
const counts = { contacts: 8, applications: 3 };
const groups: GroupRow[] = [
  {
    day: "2026-12-15",
    kind: "PAGE_VIEW",
    locale: "en",
    category: "HOME",
    referrer: "DIRECT",
    n: 3n,
  },
  {
    day: "2026-12-17",
    kind: "PAGE_VIEW",
    locale: "tr",
    category: "CMS_PAGE",
    referrer: "INTERNAL",
    n: 2n,
  },
  {
    day: "2026-12-17",
    kind: "CONTACT_SUBMITTED",
    locale: "tr",
    category: "CONTACT",
    referrer: null,
    n: 1n,
  },
  {
    day: "2026-12-17",
    kind: "JOB_APPLICATION_SUBMITTED",
    locale: "tr",
    category: "CAREER_DETAIL",
    referrer: null,
    n: 2n,
  },
];
describe("analytics report aggregation", () => {
  it("uses an exclusive next-day UTC bound", () => {
    expect(reportBounds(query)).toEqual({
      start: new Date("2026-12-15T00:00:00Z"),
      end: new Date("2026-12-18T00:00:00Z"),
    });
  });
  it("zero fills missing days and separates telemetry from retained records", () => {
    const data = assembleAnalyticsReport(query, groups, [], counts);
    expect(data.telemetry).toEqual({ pageViews: 5, contactEvents: 1, applicationEvents: 2 });
    expect(data.retainedSubmissions).toEqual(counts);
    expect(data.daily[1]).toEqual({
      day: "2026-12-16",
      pageViews: 0,
      contactEvents: 0,
      applicationEvents: 0,
    });
    expect(data.locales).toEqual([
      { locale: "en", views: 3 },
      { locale: "tr", views: 2 },
    ]);
    expect(data.categories.find((x) => x.category === "CONTACT")?.views).toBe(0);
    expect(data.referrers.find((x) => x.referrer === "DIRECT")?.views).toBe(3);
  });
  it("returns zero counts and scoped locale for empty reports", () => {
    const data = assembleAnalyticsReport({ ...query, locale: "tr" }, [], [], {
      contacts: 0,
      applications: 0,
    });
    expect(data.telemetry.pageViews).toBe(0);
    expect(data.daily).toHaveLength(3);
    expect(data.locales).toEqual([{ locale: "tr", views: 0 }]);
  });
  it("preserves bounded content ranking and numeric counts", () => {
    const id = "550e8400-e29b-41d4-a716-446655440000";
    expect(
      assembleAnalyticsReport(
        query,
        groups,
        [{ category: "CMS_PAGE", contentId: id, n: 2n }],
        counts,
      ).topContent,
    ).toEqual([{ category: "CMS_PAGE", contentId: id, views: 2 }]);
  });
});
