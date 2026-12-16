import { describe, expect, it } from "vitest";
import {
  createJobOpeningSchema,
  replaceJobOpeningSchema,
  replaceJobOpeningTranslationSchema,
  jobOpeningStatusCommandSchema,
  jobOpeningAdminListQuerySchema,
  publicJobOpeningListQuerySchema,
  publicJobOpeningParamsSchema,
  publicJobOpeningDetailSchema,
  publicJobOpeningSummarySchema,
} from "@corporate-web/contracts";
import {
  assertJobOpeningTransition,
  isJobOpeningReady,
} from "../../src/modules/career/job-opening-policy.js";
import { hasPermission } from "../../src/constants/permissions.js";
const content = {
  title: "Engineer",
  slug: "engineer",
  department: "Development",
  location: "Istanbul",
  summary: "Build applications",
  description: "Detailed description",
};
const draft = { ...content, employmentType: "FULL_TIME", workplaceType: "HYBRID" };
const tr = { ...content, title: "Mühendis", slug: "muhendis" };
describe("Job opening management", () => {
  it("creates drafts with server-controlled fields", () => {
    expect(createJobOpeningSchema.parse(draft).applicationDeadline).toBeNull();
    for (const value of [
      { status: "PUBLISHED" },
      { version: 2 },
      { publishedAt: "2026-12-16T12:00:00Z" },
      { id: "fake" },
    ])
      expect(createJobOpeningSchema.safeParse({ ...draft, ...value }).success).toBe(false);
  });
  it("requires expected versions on replacements and commands", () => {
    expect(replaceJobOpeningSchema.safeParse({ ...draft, expectedVersion: 0 }).success).toBe(true);
    expect(replaceJobOpeningSchema.safeParse(draft).success).toBe(false);
    for (const expectedVersion of [-1, 2147483647, "0", 1.5])
      expect(
        jobOpeningStatusCommandSchema.safeParse({ expectedVersion, status: "PUBLISHED" }).success,
      ).toBe(false);
  });
  it("supports only Turkish translation and strict slug validation", () => {
    expect(
      replaceJobOpeningTranslationSchema.safeParse({ ...tr, locale: "tr", expectedVersion: 0 })
        .success,
    ).toBe(true);
    expect(
      replaceJobOpeningTranslationSchema.safeParse({ ...tr, locale: "en", expectedVersion: 0 })
        .success,
    ).toBe(false);
    expect(
      publicJobOpeningParamsSchema.safeParse({ locale: "tr", slug: "../engineer" }).success,
    ).toBe(false);
  });
  it("bounds list pagination and filters", () => {
    expect(
      jobOpeningAdminListQuerySchema.parse({ status: "DRAFT", employmentType: "FULL_TIME" }),
    ).toEqual({ page: 1, limit: 20, status: "DRAFT", employmentType: "FULL_TIME" });
    expect(
      publicJobOpeningListQuerySchema.parse({
        locale: "tr",
        page: "2",
        limit: "1",
        workplaceType: "REMOTE",
      }),
    ).toEqual({ locale: "tr", page: 2, limit: 1, workplaceType: "REMOTE" });
    for (const query of [
      {},
      { locale: "de" },
      { locale: "en", status: "DRAFT" },
      { locale: "en", limit: "51" },
      { locale: "en", page: ["1", "2"] },
    ])
      expect(publicJobOpeningListQuerySchema.safeParse(query).success).toBe(false);
  });
  it("enforces the lifecycle matrix", () => {
    const states = ["DRAFT", "PUBLISHED", "CLOSED", "ARCHIVED"] as const;
    const allowed = new Set([
      "DRAFT:PUBLISHED",
      "DRAFT:ARCHIVED",
      "PUBLISHED:CLOSED",
      "CLOSED:DRAFT",
      "CLOSED:ARCHIVED",
    ]);
    for (const from of states)
      for (const to of states) {
        if (allowed.has(`${from}:${to}`))
          expect(() => assertJobOpeningTransition(from, to)).not.toThrow();
        else
          expect(() => assertJobOpeningTransition(from, to)).toThrow(
            "Invalid job status transition",
          );
      }
  });
  it("requires complete bilingual content and a strictly future deadline", () => {
    const now = new Date("2026-12-16T10:00:00Z");
    expect(isJobOpeningReady(content, tr, null, now)).toBe(true);
    expect(isJobOpeningReady(content, tr, new Date(now.getTime() + 1), now)).toBe(true);
    expect(isJobOpeningReady(content, tr, now, now)).toBe(false);
    expect(isJobOpeningReady(content, tr, new Date(now.getTime() - 1), now)).toBe(false);
    expect(isJobOpeningReady(content, null, null, now)).toBe(false);
    expect(isJobOpeningReady(content, { ...tr, description: " \n" }, null, now)).toBe(false);
  });
  it("keeps all job management permissions ADMIN-only", () => {
    for (const action of ["read", "create", "update", "publish", "delete"]) {
      expect(hasPermission("ADMIN", `job-openings:${action}`)).toBe(true);
      expect(hasPermission("EDITOR", `job-openings:${action}`)).toBe(false);
      expect(hasPermission("AUTHOR", `job-openings:${action}`)).toBe(false);
    }
  });
  it("excludes editorial metadata from public detail and description from list", () => {
    const item = {
      ...content,
      id: "12345678-1234-4234-8234-123456789abc",
      employmentType: "FULL_TIME",
      workplaceType: "HYBRID",
      locale: "en",
      alternateSlug: "muhendis",
      applicationDeadline: null,
      publishedAt: "2026-12-16T10:00:00.000Z",
    };
    expect(publicJobOpeningDetailSchema.safeParse(item).success).toBe(true);
    expect(publicJobOpeningDetailSchema.safeParse({ ...item, version: 3 }).success).toBe(false);
    expect(publicJobOpeningSummarySchema.safeParse(item).success).toBe(false);
    expect(publicJobOpeningDetailSchema.safeParse({ ...item, publishedAt: null }).success).toBe(
      false,
    );
  });
});
