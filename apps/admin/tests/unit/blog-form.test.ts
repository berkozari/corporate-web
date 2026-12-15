import { describe, expect, it } from "vitest";
import {
  blogForm,
  blogPatch,
  blogPayload,
  sameRelationships,
} from "@/features/blog/utils/blog-form";
import { createBlogPostSchema, blogPostTranslationInputSchema } from "@corporate-web/contracts";
const id = "550e8400-e29b-41d4-a716-446655440000";
describe("Blog editor payloads", () => {
  it("creates a validated post and excludes unrelated fields", () => {
    const form = { ...blogForm(), title: "Example", slug: "example", authorId: id };
    expect(createBlogPostSchema.parse(blogPayload("blog-posts", form))).toMatchObject({
      title: "Example",
      authorId: id,
      seoTitle: null,
      isFeatured: false,
    });
  });
  it("patches only changed values including explicit false and null", () => {
    const old = { ...blogForm(), isFeatured: true, seoTitle: "SEO", authorId: id };
    expect(blogPatch("blog-posts", { ...old, isFeatured: false, seoTitle: "" }, old)).toEqual({
      isFeatured: false,
      seoTitle: null,
    });
  });
  it("does not include author or featured in Turkish payload", () => {
    const form = {
      ...blogForm(),
      title: "Merhaba",
      slug: "merhaba",
      authorId: id,
      isFeatured: true,
    };
    const payload = blogPostTranslationInputSchema.parse(blogPayload("blog-posts", form, true));
    expect(payload.locale).toBe("tr");
    expect(payload).not.toHaveProperty("authorId");
    expect(payload).not.toHaveProperty("isFeatured");
  });
  it("supports nullable author linkage and false active flag", () => {
    const old = { ...blogForm(), userId: id };
    expect(blogPatch("blog-authors", { ...old, userId: "", isActive: false }, old)).toEqual({
      userId: null,
      isActive: false,
    });
  });
  it("compares relation sets without order dependence", () => {
    expect(
      sameRelationships(
        { categoryIds: ["a", "b"], tagIds: [] },
        { categoryIds: ["b", "a"], tagIds: [] },
      ),
    ).toBe(true);
    expect(
      sameRelationships({ categoryIds: ["a"], tagIds: [] }, { categoryIds: [], tagIds: ["a"] }),
    ).toBe(false);
  });
});
