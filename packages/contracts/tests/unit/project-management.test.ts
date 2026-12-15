import { describe, expect, it } from "vitest";
import {
  updateProjectSchema,
  projectListQuerySchema,
  projectMediaSchema,
  projectTranslationParamsSchema,
} from "../../src/project-management.js";

describe("Project management contracts", () => {
  it("preserves omitted PATCH fields", () =>
    expect(updateProjectSchema.parse({ title: "New title" })).toEqual({ title: "New title" }));
  it("preserves false and zero", () =>
    expect(updateProjectSchema.parse({ position: 0, isVisible: false })).toEqual({
      position: 0,
      isVisible: false,
    }));
  it("rejects empty and unknown PATCH fields", () => {
    expect(updateProjectSchema.safeParse({}).success).toBe(false);
    expect(updateProjectSchema.safeParse({ status: "PUBLISHED" }).success).toBe(false);
  });
  it("defaults list query", () =>
    expect(projectListQuerySchema.parse({})).toEqual({
      page: 1,
      limit: 20,
      sortBy: "position",
      sortOrder: "asc",
    }));
  it("parses explicit false filters", () =>
    expect(
      projectListQuerySchema.parse({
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
      expect(projectListQuerySchema.safeParse(query).success).toBe(false);
  });
  it("accepts Turkish translation route only", () => {
    const id = "b0e96bde-a6c6-4a84-9744-62bb16419669";
    expect(projectTranslationParamsSchema.safeParse({ id, locale: "tr" }).success).toBe(true);
    expect(projectTranslationParamsSchema.safeParse({ id, locale: "en" }).success).toBe(false);
  });
  it("validates relation filter", () => {
    expect(projectListQuerySchema.safeParse({ clientId: "invalid" }).success).toBe(false);
    expect(
      projectListQuerySchema.safeParse({ clientId: "b0e96bde-a6c6-4a84-9744-62bb16419669" })
        .success,
    ).toBe(true);
  });
  it("allows clearing client without resetting other fields", () => {
    expect(updateProjectSchema.parse({ clientId: null })).toEqual({ clientId: null });
  });
  it("accepts a UUID v4 or null cover", () => {
    expect(
      projectMediaSchema.safeParse({ coverMediaId: "b0e96bde-a6c6-4a84-9744-62bb16419669" })
        .success,
    ).toBe(true);
    expect(projectMediaSchema.safeParse({ coverMediaId: null }).success).toBe(true);
    expect(projectMediaSchema.safeParse({}).success).toBe(false);
  });
});
