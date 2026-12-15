import { describe, expect, it } from "vitest";
import {
  rankedContentSearchQuerySchema,
  rankedContentSearchResponseSchema,
} from "../../src/ranked-content-search.js";
const id = "12345678-1234-4234-8234-123456789abc";
const base = { locale: "en", query: " architecture " };
describe("ranked search contracts", () => {
  it("normalizes query and applies pagination defaults", () =>
    expect(rankedContentSearchQuerySchema.parse(base)).toEqual({
      locale: "en",
      query: "architecture",
      kind: "ALL",
      page: 1,
      limit: 10,
    }));
  it("accepts decimal HTTP integers and numeric repository inputs", () =>
    expect(rankedContentSearchQuerySchema.parse({ ...base, page: "20", limit: 20 }).page).toBe(20));
  it("rejects invalid pagination", () => {
    for (const page of ["", "1e1", "1.5", " 1", 0, 21, ["1", "2"], true])
      expect(rankedContentSearchQuerySchema.safeParse({ ...base, page }).success).toBe(false);
  });
  it("rejects unknown fields and repeated query parameters", () => {
    expect(rankedContentSearchQuerySchema.safeParse({ ...base, sort: "random" }).success).toBe(
      false,
    );
    expect(rankedContentSearchQuerySchema.safeParse({ ...base, query: ["a", "b"] }).success).toBe(
      false,
    );
  });
  it("rejects invalid kind, locale and control characters", () => {
    for (const extra of [{ kind: "OTHER" }, { locale: "de" }, { query: "bad\0word" }])
      expect(rankedContentSearchQuerySchema.safeParse({ ...base, ...extra }).success).toBe(false);
  });
  it("validates taxonomy filters", () => {
    expect(
      rankedContentSearchQuerySchema.safeParse({ ...base, categoryId: id, tagId: id }).success,
    ).toBe(true);
    expect(
      rankedContentSearchQuerySchema.safeParse({ ...base, kind: "PAGE", categoryId: id }).success,
    ).toBe(false);
    expect(rankedContentSearchQuerySchema.safeParse({ ...base, tagId: "invalid" }).success).toBe(
      false,
    );
  });
  it("validates the public envelope and rejects excess fields", () => {
    const item = {
      kind: "PAGE",
      id,
      locale: "en",
      slug: "page",
      title: "Page",
      publishedAt: "2026-12-15T00:00:00.000Z",
      score: 0.5,
      snippet: "Plain text",
    };
    const response = { success: true, data: { items: [item], page: 1, limit: 10, hasNext: false } };
    expect(rankedContentSearchResponseSchema.safeParse(response).success).toBe(true);
    expect(
      rankedContentSearchResponseSchema.safeParse({
        ...response,
        data: { ...response.data, items: [{ ...item, snapshot: {} }] },
      }).success,
    ).toBe(false);
  });
});
