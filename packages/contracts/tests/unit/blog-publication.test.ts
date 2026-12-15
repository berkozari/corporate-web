import { describe, expect, it } from "vitest";
import { blogPublicationCommandSchema, blogPublicationSnapshotSchema } from "../../src/index.js";
const id = "550e8400-e29b-41d4-a716-446655440000";
const hash = "a".repeat(64);
const content = {
  title: "Example",
  slug: "example",
  excerpt: "Summary",
  body: {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Content" }] }],
  },
  seoTitle: null,
  seoDescription: null,
};
const snapshot = {
  schemaVersion: 1,
  en: content,
  tr: { ...content, slug: "ornek" },
  author: { id, displayName: "Writer", slug: "writer", isActive: true, photoMediaId: null },
  coverMediaId: null,
  isFeatured: false,
  categories: [],
  tags: [],
};
describe("Blog publication contracts", () => {
  it("accepts source-fenced submission", () =>
    expect(
      blogPublicationCommandSchema.safeParse({ action: "submit", expectedSourceHash: hash })
        .success,
    ).toBe(true));
  it.each(["approve", "withdraw", "publish", "unpublish"])(
    "requires a revision and version for %s",
    (action) => {
      expect(
        blogPublicationCommandSchema.safeParse({ action, revisionId: id, expectedVersion: 0 })
          .success,
      ).toBe(true);
      expect(blogPublicationCommandSchema.safeParse({ action, revisionId: id }).success).toBe(
        false,
      );
    },
  );
  it("rejects invalid versions, hashes and arbitrary fields", () => {
    for (const input of [
      { action: "approve", revisionId: id, expectedVersion: -1 },
      { action: "submit", expectedSourceHash: "wrong" },
      { action: "publish", revisionId: id, expectedVersion: 0, snapshot },
    ])
      expect(blogPublicationCommandSchema.safeParse(input).success).toBe(false);
  });
  it("accepts a complete bilingual snapshot", () =>
    expect(blogPublicationSnapshotSchema.safeParse(snapshot).success).toBe(true));
  it("rejects missing translations and inactive authors", () => {
    expect(blogPublicationSnapshotSchema.safeParse({ ...snapshot, tr: null }).success).toBe(false);
    expect(
      blogPublicationSnapshotSchema.safeParse({
        ...snapshot,
        author: { ...snapshot.author, isActive: false },
      }).success,
    ).toBe(false);
  });
  it("rejects unsafe documents and missing taxonomy translations", () => {
    expect(
      blogPublicationSnapshotSchema.safeParse({
        ...snapshot,
        en: { ...content, body: { type: "doc", content: [{ type: "script" }] } },
      }).success,
    ).toBe(false);
    expect(
      blogPublicationSnapshotSchema.safeParse({
        ...snapshot,
        categories: [{ id, en: { name: "Category", slug: "category", description: "" }, tr: null }],
      }).success,
    ).toBe(false);
  });
});
