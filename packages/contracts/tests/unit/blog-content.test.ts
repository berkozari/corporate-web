import { describe, expect, it } from "vitest";
import * as blog from "../../src/blog-content.js";

const id = "9c570e66-8a7e-4b5b-8f71-6ab55d342121";
const post = { title: "First post", slug: "first-post", authorId: id };
const taxonomy = { name: "Engineering", slug: "engineering" };

describe("blog foundation", () => {
  it("creates an editorial post with an empty draft document", () => {
    expect(blog.createBlogPostSchema.parse(post)).toMatchObject({
      excerpt: "",
      body: { type: "doc", content: [] },
      isFeatured: false,
      seoTitle: null,
      seoDescription: null,
    });
  });
  it("requires an author UUID", () => {
    expect(blog.createBlogPostSchema.safeParse({ ...post, authorId: "bad" }).success).toBe(false);
    expect(
      blog.createBlogPostSchema.safeParse({ title: post.title, slug: post.slug }).success,
    ).toBe(false);
  });
  it("rejects publication fields and unknown properties", () => {
    for (const value of [{ status: "PUBLISHED" }, { publishedAt: null }, { unexpected: true }]) {
      expect(blog.createBlogPostSchema.safeParse({ ...post, ...value }).success).toBe(false);
    }
  });
  it("accepts a structured draft document", () => {
    expect(
      blog.blogDocumentSchema.safeParse({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Merhaba" }] }],
      }).success,
    ).toBe(true);
  });
  it("rejects malformed document envelopes", () => {
    for (const value of [
      "<p>HTML</p>",
      null,
      {},
      { type: "doc" },
      { type: "doc", content: [1] },
      { type: "other", content: [] },
    ]) {
      expect(blog.blogDocumentSchema.safeParse(value).success).toBe(false);
    }
  });
  it("rejects oversized and NUL-containing documents", () => {
    for (const text of ["x".repeat(200_001), "a\0b"]) {
      expect(
        blog.blogDocumentSchema.safeParse({ type: "doc", content: [{ type: "text", text }] })
          .success,
      ).toBe(false);
    }
  });
  it("validates titles, slug syntax and excerpt size", () => {
    for (const slug of ["", "Bad", "a/b", "a--b", "ok\n"])
      expect(blog.blogSlugSchema.safeParse(slug).success).toBe(false);
    expect(blog.createBlogPostSchema.safeParse({ ...post, title: "  " }).success).toBe(false);
    expect(blog.createBlogPostSchema.safeParse({ ...post, excerpt: "x".repeat(501) }).success).toBe(
      false,
    );
  });
  it("accepts Turkish post translation without shared fields", () => {
    const value = { title: "Türkçe", slug: "turkce", locale: "tr" };
    expect(blog.blogPostTranslationInputSchema.safeParse(value).success).toBe(true);
    expect(blog.blogPostTranslationInputSchema.safeParse({ ...value, locale: "en" }).success).toBe(
      false,
    );
    expect(blog.blogPostTranslationInputSchema.safeParse({ ...value, authorId: id }).success).toBe(
      false,
    );
  });
  it("creates independent author profiles and optional account links", () => {
    expect(
      blog.createBlogAuthorSchema.parse({ displayName: "Author", slug: "author" }),
    ).toMatchObject({ userId: null, isActive: true });
    expect(
      blog.createBlogAuthorSchema.safeParse({ displayName: "Author", slug: "author", userId: id })
        .success,
    ).toBe(true);
    expect(
      blog.createBlogAuthorSchema.safeParse({
        displayName: "Author",
        slug: "author",
        role: "ADMIN",
      }).success,
    ).toBe(false);
  });
  it("validates localized category and tag contracts", () => {
    for (const [create, translation] of [
      [blog.createBlogCategorySchema, blog.blogCategoryTranslationInputSchema],
      [blog.createBlogTagSchema, blog.blogTagTranslationInputSchema],
    ] as const) {
      expect(create.parse(taxonomy)).toMatchObject({ description: "" });
      expect(translation.safeParse({ ...taxonomy, locale: "tr" }).success).toBe(true);
      expect(translation.safeParse({ ...taxonomy, locale: "en" }).success).toBe(false);
      expect(create.safeParse({ ...taxonomy, name: " " }).success).toBe(false);
    }
  });
  it("accepts empty or distinct relationship sets", () => {
    expect(
      blog.blogPostRelationshipsSchema.safeParse({ categoryIds: [], tagIds: [] }).success,
    ).toBe(true);
    expect(
      blog.blogPostRelationshipsSchema.safeParse({ categoryIds: [id], tagIds: [id] }).success,
    ).toBe(true);
  });
  it("rejects duplicate UUIDs, malformed IDs and oversized sets", () => {
    for (const categoryIds of [
      [id, id.toUpperCase()],
      ["bad"],
      Array.from({ length: 101 }, () => id),
    ]) {
      expect(blog.blogPostRelationshipsSchema.safeParse({ categoryIds, tagIds: [] }).success).toBe(
        false,
      );
    }
  });
});
