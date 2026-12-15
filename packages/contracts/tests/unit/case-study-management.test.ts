import { describe, expect, it } from "vitest";
import {
  updateCaseStudySchema,
  caseStudyListQuerySchema,
  caseStudyMediaSchema,
  caseStudyTranslationParamsSchema,
} from "../../src/case-study-management.js";

describe("CaseStudy management contracts", () => {
  it("preserves omitted PATCH fields", () =>
    expect(updateCaseStudySchema.parse({ title: "New title" })).toEqual({ title: "New title" }));
  it("preserves false and zero", () =>
    expect(updateCaseStudySchema.parse({ position: 0, isVisible: false })).toEqual({
      position: 0,
      isVisible: false,
    }));
  it("rejects empty and unknown PATCH fields", () => {
    expect(updateCaseStudySchema.safeParse({}).success).toBe(false);
    expect(updateCaseStudySchema.safeParse({ status: "PUBLISHED" }).success).toBe(false);
  });
  it("defaults list query", () =>
    expect(caseStudyListQuerySchema.parse({})).toEqual({
      page: 1,
      limit: 20,
      sortBy: "position",
      sortOrder: "asc",
    }));
  it("parses explicit false filters", () =>
    expect(
      caseStudyListQuerySchema.parse({
        page: "2",
        limit: "10",
        isVisible: "false",
        isFeatured: "true",
      }),
    ).toMatchObject({ page: 2, limit: 10, isVisible: false, isFeatured: true }));
  it("rejects invalid list queries", () => {
    for (const query of [
      { limit: "101" },
      { page: "0" },
      { page: "1e2" },
      { isVisible: "yes" },
      { sortBy: "body" },
      { search: "\0" },
      { page: ["1", "2"] },
    ])
      expect(caseStudyListQuerySchema.safeParse(query).success).toBe(false);
  });
  it("accepts Turkish translation route only", () => {
    const id = "b0e96bde-a6c6-4a84-9744-62bb16419669";
    expect(caseStudyTranslationParamsSchema.safeParse({ id, locale: "tr" }).success).toBe(true);
    expect(caseStudyTranslationParamsSchema.safeParse({ id, locale: "en" }).success).toBe(false);
  });
  it("validates relation filter", () => {
    expect(caseStudyListQuerySchema.safeParse({ projectId: "invalid" }).success).toBe(false);
    expect(
      caseStudyListQuerySchema.safeParse({ projectId: "b0e96bde-a6c6-4a84-9744-62bb16419669" })
        .success,
    ).toBe(true);
  });
  it("rejects project reassignment", () => {
    expect(
      updateCaseStudySchema.safeParse({ projectId: "b0e96bde-a6c6-4a84-9744-62bb16419669" })
        .success,
    ).toBe(false);
  });
  it("accepts a UUID v4 or null cover", () => {
    expect(
      caseStudyMediaSchema.safeParse({ coverMediaId: "b0e96bde-a6c6-4a84-9744-62bb16419669" })
        .success,
    ).toBe(true);
    expect(caseStudyMediaSchema.safeParse({ coverMediaId: null }).success).toBe(true);
    expect(caseStudyMediaSchema.safeParse({}).success).toBe(false);
  });
});
