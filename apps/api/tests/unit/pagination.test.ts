import { describe, expect, it } from "vitest";

import { paginationQuerySchema } from "../../src/schemas/pagination.schema.js";

import { createPaginationMeta, getPaginationOffset } from "../../src/utils/pagination.js";

describe("pagination query validation", () => {
  it("applies default pagination values", () => {
    expect(paginationQuerySchema.parse({})).toEqual({
      page: 1,
      limit: 20,
    });
  });

  it("converts query strings to numbers", () => {
    expect(
      paginationQuerySchema.parse({
        page: "2",
        limit: "10",
      }),
    ).toEqual({
      page: 2,
      limit: 10,
    });
  });

  it.each(["0", "-1", "1.5", "", "abc", "1e2", "10001"])("rejects invalid page: %s", (page) => {
    expect(paginationQuerySchema.safeParse({ page }).success).toBe(false);
  });

  it.each(["0", "101", "-10", "", "1.5"])("rejects invalid limit: %s", (limit) => {
    expect(paginationQuerySchema.safeParse({ limit }).success).toBe(false);
  });

  it("rejects repeated query parameters", () => {
    expect(
      paginationQuerySchema.safeParse({
        page: ["1", "2"],
      }).success,
    ).toBe(false);
  });

  it("rejects boolean values", () => {
    expect(
      paginationQuerySchema.safeParse({
        page: true,
      }).success,
    ).toBe(false);
  });

  it("rejects unknown query parameters", () => {
    expect(
      paginationQuerySchema.safeParse({
        unknown: "value",
      }).success,
    ).toBe(false);
  });
});

describe("pagination calculations", () => {
  it("returns offset zero for the first page", () => {
    expect(
      getPaginationOffset({
        page: 1,
        limit: 20,
      }),
    ).toBe(0);
  });

  it("calculates the correct page offset", () => {
    expect(
      getPaginationOffset({
        page: 3,
        limit: 10,
      }),
    ).toBe(20);
  });

  it("calculates first-page metadata", () => {
    expect(createPaginationMeta({ page: 1, limit: 20 }, 45)).toEqual({
      page: 1,
      limit: 20,
      total: 45,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: false,
    });
  });

  it("calculates last-page metadata", () => {
    const result = createPaginationMeta({ page: 3, limit: 20 }, 45);

    expect(result.hasNextPage).toBe(false);
    expect(result.hasPreviousPage).toBe(true);
  });

  it("handles empty datasets", () => {
    const result = createPaginationMeta({ page: 1, limit: 20 }, 0);

    expect(result.totalPages).toBe(0);
    expect(result.hasNextPage).toBe(false);
    expect(result.hasPreviousPage).toBe(false);
  });

  it("handles pages beyond the last page", () => {
    const result = createPaginationMeta({ page: 5, limit: 20 }, 45);

    expect(result.totalPages).toBe(3);
    expect(result.hasNextPage).toBe(false);
  });

  it("handles exact page boundaries", () => {
    expect(createPaginationMeta({ page: 2, limit: 20 }, 40).totalPages).toBe(2);
  });
});
