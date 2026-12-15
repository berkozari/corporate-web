import { describe, expect, it } from "vitest";
import {
  updateServiceSchema,
  serviceListQuerySchema,
  serviceMediaSchema,
  serviceTranslationParamsSchema,
} from "../../src/service-management.js";

describe("Service management contracts", () => {
  it("preserves omitted PATCH fields", () =>
    expect(updateServiceSchema.parse({ title: "New title" })).toEqual({ title: "New title" }));
  it("preserves false and zero", () =>
    expect(updateServiceSchema.parse({ position: 0, isVisible: false })).toEqual({
      position: 0,
      isVisible: false,
    }));
  it("rejects empty and unknown PATCH fields", () => {
    expect(updateServiceSchema.safeParse({}).success).toBe(false);
    expect(updateServiceSchema.safeParse({ status: "PUBLISHED" }).success).toBe(false);
  });
  it("defaults list query", () =>
    expect(serviceListQuerySchema.parse({})).toEqual({
      page: 1,
      limit: 20,
      sortBy: "position",
      sortOrder: "asc",
    }));
  it("parses explicit false filters", () =>
    expect(
      serviceListQuerySchema.parse({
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
      expect(serviceListQuerySchema.safeParse(query).success).toBe(false);
  });
  it("accepts Turkish translation route only", () => {
    const id = "b0e96bde-a6c6-4a84-9744-62bb16419669";
    expect(serviceTranslationParamsSchema.safeParse({ id, locale: "tr" }).success).toBe(true);
    expect(serviceTranslationParamsSchema.safeParse({ id, locale: "en" }).success).toBe(false);
  });
  it("accepts a UUID v4 or null cover", () => {
    expect(
      serviceMediaSchema.safeParse({ coverMediaId: "b0e96bde-a6c6-4a84-9744-62bb16419669" })
        .success,
    ).toBe(true);
    expect(serviceMediaSchema.safeParse({ coverMediaId: null }).success).toBe(true);
    expect(serviceMediaSchema.safeParse({}).success).toBe(false);
  });
});
