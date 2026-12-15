import { describe, expect, it } from "vitest";
import {
  checkBlogSnapshot,
  hashBlogSource,
} from "../../src/modules/blog/blog-publication-policy.js";
const id = "550e8400-e29b-41d4-a716-446655440000";
const localized = {
  title: "Example",
  slug: "example",
  excerpt: "",
  body: {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Content" }] }],
  },
  seoTitle: null,
  seoDescription: null,
};
const source = {
  schemaVersion: 1,
  en: localized,
  tr: { ...localized, slug: "ornek" },
  author: { id, displayName: "Writer", slug: "writer", isActive: true, photoMediaId: null },
  coverMediaId: null,
  isFeatured: false,
  categories: [],
  tags: [],
};
describe("Blog publication policy", () => {
  it("hashes equivalent objects independently of key order", () => {
    expect(hashBlogSource({ a: 1, b: { x: 2, y: 3 } })).toBe(
      hashBlogSource({ b: { y: 3, x: 2 }, a: 1 }),
    );
  });
  it("preserves array order and detects content changes", () => {
    expect(hashBlogSource({ items: [1, 2] })).not.toBe(hashBlogSource({ items: [2, 1] }));
    expect(hashBlogSource(source)).not.toBe(hashBlogSource({ ...source, isFeatured: true }));
  });
  it("accepts only complete non-blank bilingual content", () => {
    expect(checkBlogSnapshot(source).blockers).toEqual([]);
    expect(checkBlogSnapshot({ ...source, tr: null }).snapshot).toBeNull();
    expect(
      checkBlogSnapshot({ ...source, en: { ...localized, body: { type: "doc", content: [] } } })
        .snapshot,
    ).toBeNull();
  });
  it("rejects a missing taxonomy translation and inactive author", () => {
    expect(
      checkBlogSnapshot({ ...source, author: { ...source.author, isActive: false } }).snapshot,
    ).toBeNull();
    expect(
      checkBlogSnapshot({
        ...source,
        categories: [{ id, en: { name: "Example", slug: "example", description: "" }, tr: null }],
      }).snapshot,
    ).toBeNull();
  });
});
