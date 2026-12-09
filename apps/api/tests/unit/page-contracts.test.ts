import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  createPageSchema,
  updatePageSchema,
  pageListQuerySchema,
  pageIdParamsSchema,
  pageDetailResponseSchema,
  pageSummarySchema,
} from "@corporate-web/contracts";
import {
  serializePageDetail,
  serializePageSummary,
} from "../../src/controllers/page.controller.js";
const valid = { title: "  About us  ", slug: "about-us" };
const id = randomUUID();
const row = {
  id,
  title: "About us",
  slug: "about-us",
  body: "Plain text",
  status: "DRAFT" as const,
  seoTitle: null,
  seoDescription: null,
  createdById: id,
  updatedById: id,
  publishedAt: null,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-01T00:00:00Z"),
};
describe("Shared page contracts", () => {
  it("normalizes title and defaults body", () =>
    expect(createPageSchema.parse(valid)).toEqual({
      title: "About us",
      slug: "about-us",
      body: "",
    }));
  it.each([
    { status: "PUBLISHED" },
    { createdById: id },
    { publishedAt: null },
    { seoTitle: "SEO" },
    { id },
  ])("rejects server-owned fields %#", (extra) =>
    expect(createPageSchema.safeParse({ ...valid, ...extra }).success).toBe(false),
  );
  it.each(["About", "a--b", "a/b", "a\n", ""])("rejects invalid slug %j", (slug) =>
    expect(createPageSchema.safeParse({ ...valid, slug }).success).toBe(false),
  );
  it("rejects an empty patch", () => expect(updatePageSchema.safeParse({}).success).toBe(false));
  it("supports an empty body patch", () =>
    expect(updatePageSchema.parse({ body: "" })).toEqual({ body: "" }));
  it("rejects oversized body", () =>
    expect(updatePageSchema.safeParse({ body: "a".repeat(100001) }).success).toBe(false));
  it("rejects NUL", () =>
    expect(updatePageSchema.safeParse({ body: String.fromCharCode(0) }).success).toBe(false));
  it("validates query defaults and coerces numbers", () =>
    expect(pageListQuerySchema.parse({ page: "2" })).toEqual({
      page: 2,
      limit: 20,
      sortBy: "updatedAt",
      sortOrder: "desc",
    }));
  it.each([
    { limit: "101" },
    { page: "1.5" },
    { status: "UNKNOWN" },
    { sortBy: "body" },
    { search: ["a", "b"] },
  ])("rejects invalid query %#", (query) =>
    expect(pageListQuerySchema.safeParse(query).success).toBe(false),
  );
  it("rejects invalid UUID", () =>
    expect(pageIdParamsSchema.safeParse({ id: "bad" }).success).toBe(false));
  it("serializes only summary fields", () => {
    const data = serializePageSummary(row);
    expect(pageSummarySchema.safeParse(data).success).toBe(true);
    expect(data).not.toHaveProperty("body");
    expect(data).not.toHaveProperty("seoTitle");
  });
  it("serializes detail dates and content", () => {
    const data = serializePageDetail(row);
    expect(pageDetailResponseSchema.safeParse({ success: true, data }).success).toBe(true);
    expect(data.createdAt).toBe("2026-01-01T00:00:00.000Z");
    expect(data.body).toBe("Plain text");
  });
});
