import { describe, expect, it } from "vitest";
import {
  cutoff,
  mayApply,
  orphanId,
  retentionSchema,
} from "../../src/modules/retention/retention-policy.js";
import { retentionFilters, runRetention } from "../../src/modules/retention/retention.service.js";
import type { PrismaClient } from "../../src/generated/prisma/client.js";

describe("contact career retention", () => {
  const policy = retentionSchema.parse({});
  it("defaults to disabled dry run", () => {
    expect(policy.CONTACT_CAREER_RETENTION_ENABLED).toBe("false");
    expect(policy.CONTACT_CAREER_RETENTION_DRY_RUN).toBe("true");
    expect(mayApply(policy, [])).toBe(false);
    expect(() => mayApply(policy, ["--apply", "--offline-confirmed"])).toThrow();
  });
  it("requires both flags and explicit offline confirmation", () => {
    const enabled = retentionSchema.parse({
      CONTACT_CAREER_RETENTION_ENABLED: "true",
      CONTACT_CAREER_RETENTION_DRY_RUN: "false",
    });
    expect(mayApply(enabled, ["--apply", "--offline-confirmed"])).toBe(true);
    expect(() => mayApply(enabled, ["--apply"])).toThrow();
  });
  it.each(["0", "-1", "1.5", "", "3651"])("rejects invalid days %s", (value) => {
    expect(retentionSchema.safeParse({ CONTACT_RETENTION_DAYS: value }).success).toBe(false);
  });
  it("uses an exact UTC duration", () => {
    expect(cutoff(new Date("2026-12-16T00:00:00Z"), 1).toISOString()).toBe(
      "2026-12-15T00:00:00.000Z",
    );
  });
  it("accepts only canonical private CV keys", () => {
    const id = "00000000-0000-4000-8000-000000000000";
    expect(orphanId(`career/cv/${id}.pdf`)).toBe(id);
    expect(orphanId(`media/${id}.pdf`)).toBeUndefined();
    expect(orphanId(`career/cv/${id}.pdf/other`)).toBeUndefined();
  });
  it("protects active records, recent notes and unsettled email", () => {
    const now = new Date("2026-12-16T00:00:00Z");
    const filters = retentionFilters(policy, now);
    expect(filters.contact.status).toEqual({ in: ["RESOLVED", "SPAM", "ARCHIVED"] });
    expect(filters.application.status).toEqual({ in: ["REJECTED", "WITHDRAWN"] });
    expect(filters.contact.notes).toEqual({ none: { createdAt: { gt: cutoff(now, 365) } } });
    expect(filters.application.emailOutbox).toMatchObject({
      none: {
        OR: [{ status: { notIn: ["SENT", "CANCELLED"] } }, { updatedAt: { gt: cutoff(now, 180) } }],
      },
    });
  });
  it("rejects disabled apply before accessing database", async () => {
    await expect(runRetention({} as PrismaClient, policy, true, async () => {})).rejects.toThrow(
      "Retention apply disabled",
    );
  });
});
