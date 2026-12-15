import { describe, expect, it } from "vitest";
import {
  publicBlogListQuerySchema,
  publicBlogParamsSchema,
  publicBlogMediaParamsSchema,
  publicBlogDetailResponseSchema,
} from "../../src/public-blog.js";
const id = "12345678-1234-4234-8234-123456789abc";
const detail = {
  id,
  locale: "en",
  slug: "article",
  title: "Title",
  excerpt: "Excerpt",
  publishedAt: "2026-12-15T10:00:00.000Z",
  isFeatured: false,
  coverMediaId: null,
  author: { displayName: "Writer", slug: "writer", photoMediaId: null },
  categories: [],
  tags: [],
  body: {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Text" }] }],
  },
  seoTitle: null,
  seoDescription: null,
  alternates: { en: "article", tr: "yazi" },
  related: [],
};
describe("public blog contracts", () => {
  it("normalizes list pagination and filters", () => {
    expect(publicBlogListQuerySchema.parse({ locale: "tr", page: "2", categoryId: id })).toEqual({
      locale: "tr",
      page: 2,
      limit: 10,
      categoryId: id,
    });
  });
  it("rejects invalid locale, pagination, filter and extra fields", () => {
    for (const extra of [
      { locale: "de" },
      { page: 21 },
      { limit: "0" },
      { tagId: "bad" },
      { draft: true },
    ])
      expect(publicBlogListQuerySchema.safeParse({ locale: "en", ...extra }).success).toBe(false);
  });
  it("rejects unsafe route segments and non-v4 media ids", () => {
    expect(publicBlogParamsSchema.safeParse({ locale: "en", slug: "../private" }).success).toBe(
      false,
    );
    expect(
      publicBlogMediaParamsSchema.safeParse({ locale: "en", slug: "article", mediaId: "bad" })
        .success,
    ).toBe(false);
  });
  it("validates a localized public document", () => {
    expect(publicBlogDetailResponseSchema.safeParse({ success: true, data: detail }).success).toBe(
      true,
    );
  });
  it("rejects raw revision fields and unsafe documents", () => {
    expect(
      publicBlogDetailResponseSchema.safeParse({
        success: true,
        data: { ...detail, sourceHash: "internal" },
      }).success,
    ).toBe(false);
    expect(
      publicBlogDetailResponseSchema.safeParse({
        success: true,
        data: { ...detail, body: { type: "doc", content: [{ type: "script" }] } },
      }).success,
    ).toBe(false);
  });
});
