import { describe, expect, it } from "vitest";
import {
  updateBlogPostSchema,
  updateBlogAuthorSchema,
  blogPostListQuerySchema,
  blogAuthorListQuerySchema,
  blogTranslationParamsSchema,
  blogPostMediaSchema,
  blogAuthorMediaSchema,
} from "../../src/blog-management.js";
const id = "b0e96bde-a6c6-4a84-9744-62bb16419669";
describe("Blog management contracts", () => {
  it("keeps absent post PATCH fields absent", () =>
    expect(updateBlogPostSchema.parse({ title: "Changed" })).toEqual({ title: "Changed" }));
  it("keeps explicit empty, false and null", () =>
    expect(updateBlogPostSchema.parse({ excerpt: "", isFeatured: false, seoTitle: null })).toEqual({
      excerpt: "",
      isFeatured: false,
      seoTitle: null,
    }));
  it("rejects empty, publication and taxonomy writes", () => {
    for (const input of [{}, { status: "PUBLISHED" }, { categoryIds: [] }, { authorId: null }])
      expect(updateBlogPostSchema.safeParse(input).success).toBe(false);
  });
  it("preserves author PATCH fields", () =>
    expect(updateBlogAuthorSchema.parse({ isActive: false })).toEqual({ isActive: false }));
  it("accepts unlinking a user but not role mutations", () => {
    expect(updateBlogAuthorSchema.parse({ userId: null })).toEqual({ userId: null });
    expect(updateBlogAuthorSchema.safeParse({ role: "ADMIN" }).success).toBe(false);
    expect(updateBlogAuthorSchema.safeParse({}).success).toBe(false);
  });
  it("defaults post pagination and sorting", () =>
    expect(blogPostListQuerySchema.parse({})).toEqual({
      page: 1,
      limit: 20,
      sortBy: "updatedAt",
      sortOrder: "desc",
    }));
  it("parses post filters", () =>
    expect(
      blogPostListQuerySchema.parse({ authorId: id, isFeatured: "false", page: "2" }),
    ).toMatchObject({ authorId: id, isFeatured: false, page: 2 }));
  it("parses active author filters", () =>
    expect(
      blogAuthorListQuerySchema.parse({ isActive: "false", sortBy: "displayName" }),
    ).toMatchObject({ isActive: false, sortBy: "displayName" }));
  it("rejects invalid and unknown query values", () => {
    for (const input of [
      { page: "0" },
      { limit: "101" },
      { search: "\0" },
      { sortBy: "body" },
      { isFeatured: "yes" },
      { page: ["1", "2"] },
    ])
      expect(blogPostListQuerySchema.safeParse(input).success).toBe(false);
    expect(blogAuthorListQuerySchema.safeParse({ isActive: "yes" }).success).toBe(false);
  });
  it("accepts only Turkish translation routes", () => {
    expect(blogTranslationParamsSchema.safeParse({ id, locale: "tr" }).success).toBe(true);
    expect(blogTranslationParamsSchema.safeParse({ id, locale: "en" }).success).toBe(false);
  });
  it("validates independent media references", () => {
    expect(blogPostMediaSchema.parse({ coverMediaId: id })).toEqual({ coverMediaId: id });
    expect(blogAuthorMediaSchema.parse({ photoMediaId: null })).toEqual({ photoMediaId: null });
    expect(blogPostMediaSchema.safeParse({}).success).toBe(false);
    expect(blogAuthorMediaSchema.safeParse({ coverMediaId: id }).success).toBe(false);
  });
});
