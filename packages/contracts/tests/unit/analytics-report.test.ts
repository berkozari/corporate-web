import { describe, expect, it } from "vitest";
import { analyticsReportQuerySchema } from "../../src/analytics-report.js";
describe("analytics report filters", () => {
  it.each([
    { from: "2026-01-01", to: "2026-03-31" },
    { from: "2024-02-29", to: "2024-02-29", locale: "tr" },
  ])("accepts valid UTC dates $from", (value) =>
    expect(analyticsReportQuerySchema.safeParse(value).success).toBe(true),
  );
  it.each([
    { from: "2026-01-01", to: "2026-04-01" },
    { from: "2026-02-30", to: "2026-03-01" },
    { from: "2026-03-02", to: "2026-03-01" },
    { from: "2026-01-01", to: "2026-01-01", locale: "de" },
    { from: ["2026-01-01", "2026-01-02"], to: "2026-01-03" },
    { from: "2026-01-01", to: "2026-01-03", extra: "1" },
    { from: "2026-01-01T00:00:00Z", to: "2026-01-03" },
  ])("rejects invalid filters %#", (value) =>
    expect(analyticsReportQuerySchema.safeParse(value).success).toBe(false),
  );
});
