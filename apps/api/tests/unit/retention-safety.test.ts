import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "../../src/generated/prisma/client.js";
import {
  mayApply,
  orphanId,
  retentionSchema,
} from "../../src/modules/retention/retention-policy.js";
import { retentionFilters, runRetention } from "../../src/modules/retention/retention.service.js";

describe("Retention safety guardrails", () => {
  const policy = retentionSchema.parse({});
  const now = new Date("2026-12-16T00:00:00.000Z");

  it("protects hired and active applications", () => {
    const filters = retentionFilters(policy, now);

    expect(filters.application.status).toEqual({
      in: ["REJECTED", "WITHDRAWN"],
    });
  });

  it("protects active contact submissions", () => {
    const filters = retentionFilters(policy, now);

    expect(filters.contact.status).toEqual({
      in: ["RESOLVED", "SPAM", "ARCHIVED"],
    });
  });

  it("rejects apply while dry-run is enabled", () => {
    const config = retentionSchema.parse({
      CONTACT_CAREER_RETENTION_ENABLED: "true",
      CONTACT_CAREER_RETENTION_DRY_RUN: "true",
    });

    expect(() => mayApply(config, ["--apply", "--offline-confirmed"])).toThrow();
  });

  it("rejects invalid execution flags", () => {
    expect(() => mayApply(policy, ["--force"])).toThrow();
    expect(() => mayApply(policy, ["--apply"])).toThrow();
    expect(() => mayApply(policy, ["--offline-confirmed"])).toThrow();
  });

  it.each([
    "",
    "../private.pdf",
    "media/private.pdf",
    "career/cv/invalid.pdf",
    "career/cv/../../private.pdf",
    "career/cv/file.exe",
  ])("rejects noncanonical storage key %s", (key) => {
    expect(orphanId(key)).toBeUndefined();
  });

  it("does not access database or storage on disabled apply", async () => {
    const transaction = vi.fn();
    const removeCv = vi.fn();

    const db = {
      $transaction: transaction,
    } as unknown as PrismaClient;

    await expect(runRetention(db, policy, true, removeCv, now)).rejects.toThrow();

    expect(transaction).not.toHaveBeenCalled();
    expect(removeCv).not.toHaveBeenCalled();
  });
});
