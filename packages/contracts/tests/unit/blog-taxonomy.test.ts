import { describe, expect, it } from "vitest";
import {
  blogTaxonomyListQuerySchema,
  updateBlogTaxonomySchema,
  replaceBlogPostRelationshipsSchema,
  blogPostRelationshipsResponseSchema,
} from "../../src/blog-taxonomy.js";
import { blogPostListQuerySchema } from "../../src/blog-management.js";
const id = "b0e96bde-a6c6-4a84-9744-62bb16419669";
const empty = { categoryIds: [], tagIds: [] };
describe("Blog taxonomy contracts", () => {
  it("preserves omitted PATCH fields", () =>
    expect(updateBlogTaxonomySchema.parse({ name: "News" })).toEqual({ name: "News" }));
  it("accepts explicit empty description", () =>
    expect(updateBlogTaxonomySchema.parse({ description: "" })).toEqual({ description: "" }));
  it("rejects empty, unknown and invalid fields", () => {
    for (const value of [
      {},
      { name: " " },
      { slug: "bad slug" },
      { description: "\0" },
      { isVisible: true },
    ])
      expect(updateBlogTaxonomySchema.safeParse(value).success).toBe(false);
  });
  it("defaults pagination and stable sorting", () =>
    expect(blogTaxonomyListQuerySchema.parse({})).toEqual({
      page: 1,
      limit: 20,
      sortBy: "name",
      sortOrder: "asc",
    }));
  it("validates search and paging", () => {
    expect(blogTaxonomyListQuerySchema.parse({ page: "2", search: " News " })).toMatchObject({
      page: 2,
      search: "News",
    });
    for (const value of [
      { limit: "101" },
      { page: "0" },
      { search: "\0" },
      { sortBy: "body" },
      { unknown: true },
    ])
      expect(blogTaxonomyListQuerySchema.safeParse(value).success).toBe(false);
  });
  it("requires both complete expected and next sets", () => {
    expect(
      replaceBlogPostRelationshipsSchema.safeParse({
        expected: empty,
        next: { categoryIds: [id], tagIds: [] },
      }).success,
    ).toBe(true);
    for (const value of [
      { next: empty },
      { expected: empty, next: { categoryIds: [] } },
      { expected: empty, next: empty, force: true },
    ])
      expect(replaceBlogPostRelationshipsSchema.safeParse(value).success).toBe(false);
  });
  it("rejects case-insensitive duplicates and invalid IDs", () => {
    for (const categoryIds of [[id, id.toUpperCase()], ["invalid"], Array(101).fill(id)])
      expect(
        replaceBlogPostRelationshipsSchema.safeParse({
          expected: empty,
          next: { categoryIds, tagIds: [] },
        }).success,
      ).toBe(false);
  });
  it("supports clearing both sets and no-op writes", () =>
    expect(replaceBlogPostRelationshipsSchema.parse({ expected: empty, next: empty })).toEqual({
      expected: empty,
      next: empty,
    }));
  it("validates relationship response", () =>
    expect(blogPostRelationshipsResponseSchema.parse({ success: true, data: empty }).data).toEqual(
      empty,
    ));
  it("adds independent post taxonomy filters", () => {
    expect(blogPostListQuerySchema.parse({ categoryId: id, tagId: id })).toMatchObject({
      categoryId: id,
      tagId: id,
    });
    expect(blogPostListQuerySchema.safeParse({ categoryId: "bad" }).success).toBe(false);
  });
});
