import { describe, expect, it } from "vitest";
import {
  analyticsRetentionSchema,
  analyticsRetentionCutoff,
  assertLocalAnalyticsRetention,
  retentionMode,
} from "../../src/modules/retention/analytics-retention-policy.js";

const args = ["--apply", "--offline-confirmed"];
const enabled = { ANALYTICS_RETENTION_ENABLED: "true", ANALYTICS_RETENTION_DRY_RUN: "false" };

describe("analytics retention policy", () => {
  it("defaults to 90/365 days, bounded batch and dry-run", () => {
    const policy = analyticsRetentionSchema.parse({});
    expect(policy).toMatchObject({
      ANALYTICS_RETENTION_DAYS: 90,
      AUDIT_RETENTION_DAYS: 365,
      ANALYTICS_RETENTION_BATCH_SIZE: 500,
    });
    expect(retentionMode(policy, [])).toBe(false);
    expect(() => retentionMode(policy, args)).toThrow();
  });
  it("requires both explicit flags and enabled configuration", () => {
    const policy = analyticsRetentionSchema.parse(enabled);
    expect(retentionMode(policy, args)).toBe(true);
    expect(retentionMode(policy, [])).toBe(false);
    expect(() => retentionMode(policy, ["--apply"])).toThrow();
    expect(() =>
      retentionMode(
        analyticsRetentionSchema.parse({ ...enabled, ANALYTICS_RETENTION_DRY_RUN: "true" }),
        args,
      ),
    ).toThrow();
  });
  it.each(["0", "-1", "1.5", "NaN", "1001"])("rejects invalid batch size %s", (value) => {
    expect(
      analyticsRetentionSchema.safeParse({ ANALYTICS_RETENTION_BATCH_SIZE: value }).success,
    ).toBe(false);
  });
  it("rejects invalid day values and boolean flags", () => {
    expect(analyticsRetentionSchema.safeParse({ AUDIT_RETENTION_DAYS: "3651" }).success).toBe(
      false,
    );
    expect(analyticsRetentionSchema.safeParse({ ANALYTICS_RETENTION_DAYS: "0" }).success).toBe(
      false,
    );
    expect(analyticsRetentionSchema.safeParse({ ANALYTICS_RETENTION_ENABLED: "1" }).success).toBe(
      false,
    );
  });
  it("uses exact UTC elapsed days", () => {
    expect(analyticsRetentionCutoff(new Date("2026-03-30T12:00:00Z"), 1).toISOString()).toBe(
      "2026-03-29T12:00:00.000Z",
    );
    expect(() => analyticsRetentionCutoff(new Date(NaN), 1)).toThrow();
  });
  it("allows only expected local development databases", () => {
    expect(() =>
      assertLocalAnalyticsRetention("postgresql://u:p@127.0.0.1:5435/corporate_web", "development"),
    ).not.toThrow();
    expect(() =>
      assertLocalAnalyticsRetention("postgresql://u:p@localhost:5435/corporate_web_test", "test"),
    ).not.toThrow();
    for (const url of [
      "postgresql://u:p@db.example.invalid:5435/corporate_web",
      "postgresql://u:p@localhost:5432/corporate_web",
      "postgresql://u:p@localhost:5435/other",
      "postgresql://u:p@localhost:5435/corporate_web?host=remote",
    ]) {
      expect(() => assertLocalAnalyticsRetention(url, "development")).toThrow();
    }
    expect(() =>
      assertLocalAnalyticsRetention("postgresql://u:p@localhost:5435/corporate_web", "production"),
    ).toThrow();
  });
  it.each(["production", "staging", "", "DEVELOPMENT"])(
    "rejects an unsupported execution environment %s",
    (nodeEnv) => {
      expect(() =>
        assertLocalAnalyticsRetention("postgresql://u:p@localhost:5435/corporate_web", nodeEnv),
      ).toThrow("Explicit local development database required");
    },
  );

  it("rejects malformed database URLs with a sanitized error", () => {
    expect(() => assertLocalAnalyticsRetention("fixture-private-url", "development")).toThrow(
      "Explicit local development database required",
    );
  });

  it("allows the explicit public schema for local databases", () => {
    expect(() =>
      assertLocalAnalyticsRetention(
        "postgresql://u:p@127.0.0.1:5435/corporate_web?schema=public",
        "development",
      ),
    ).not.toThrow();
  });

  it.each([
    "?schema=private",
    "?schema=",
    "?schema=public&host=remote",
    "?schema=public&schema=private",
    "?schema=public&schema=public",
    "?sslmode=disable",
    "?schema=public#fragment",
  ])("rejects unsafe connection options %s", (query) => {
    expect(() =>
      assertLocalAnalyticsRetention(
        `postgresql://u:p@127.0.0.1:5435/corporate_web${query}`,
        "development",
      ),
    ).toThrow("Explicit local development database required");
  });
});
