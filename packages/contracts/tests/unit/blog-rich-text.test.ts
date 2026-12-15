import { describe, expect, it } from "vitest";
import {
  blogDocumentSchema,
  createBlogPostSchema,
  blogPostTranslationInputSchema,
} from "../../src/blog-content.js";
import { updateBlogPostSchema } from "../../src/blog-management.js";
import { isBlogDocument, isSafeBlogLink } from "../../src/blog-rich-text.js";

const text = (value: string, marks?: unknown[]) => ({
  type: "text",
  text: value,
  ...(marks ? { marks } : {}),
});
const paragraph = (...content: unknown[]) => ({ type: "paragraph", content });
const doc = (...content: unknown[]) => ({ type: "doc", content });
const link = (href: string) => ({
  type: "link",
  attrs: { href, target: null, rel: null, class: null, title: null },
});
const reject = (value: unknown) => expect(blogDocumentSchema.safeParse(value).success).toBe(false);

describe("strict blog rich text policy", () => {
  it("preserves empty and localized documents", () => {
    for (const value of [doc(), doc(paragraph()), doc(paragraph(text("Türkçe çığ öşü")))])
      expect(blogDocumentSchema.parse(value)).toEqual(value);
  });
  it("accepts enabled block nodes and Tiptap attributes", () => {
    const value = doc(
      { type: "heading", attrs: { level: 2 }, content: [text("Title")] },
      { type: "blockquote", content: [paragraph(text("Quote"))] },
      {
        type: "orderedList",
        attrs: { start: 2, type: null },
        content: [{ type: "listItem", content: [paragraph(text("First"))] }],
      },
      { type: "bulletList", content: [{ type: "listItem", content: [paragraph()] }] },
      { type: "codeBlock", attrs: { language: "typescript" }, content: [text("const x = 1;")] },
      { type: "horizontalRule" },
      paragraph({ type: "hardBreak" }),
    );
    expect(blogDocumentSchema.parse(value)).toEqual(value);
  });
  it("accepts supported marks and safe hrefs", () => {
    expect(
      isBlogDocument(
        doc(
          paragraph(
            text("Hello", [
              { type: "bold" },
              { type: "italic" },
              { type: "underline" },
              { type: "strike" },
              link("/en/blog"),
            ]),
            text("code", [{ type: "code" }]),
          ),
        ),
      ),
    ).toBe(true);
    for (const url of [
      "https://example.com/a?q=1#part",
      "/",
      "/tr/blog?q=hello%20world",
      "/en/blog#top",
    ])
      expect(isSafeBlogLink(url)).toBe(true);
  });
  it("rejects dangerous and ambiguous links", () => {
    for (const href of [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "data:text/html,x",
      "vbscript:x",
      "http://example.com",
      "//example.com",
      "/\\example.com",
      " https://example.com",
      "https://user:pass@example.com",
      "https://",
      "https://example.com/%0a",
      "https://example.com/\tfoo",
      "mailto:x@example.com",
      "relative",
      "#fragment",
    ]) {
      expect(isSafeBlogLink(href)).toBe(false);
      reject(doc(paragraph(text("link", [link(href)]))));
    }
  });
  it("rejects unknown nodes, HTML payloads and unexpected attributes", () => {
    for (const value of [
      doc({ type: "script", content: [] }),
      doc({ type: "image", attrs: { src: "https://example.com/a" } }),
      doc({ type: "iframe" }),
      doc({ type: "paragraph", attrs: { onclick: "alert(1)" } }),
      doc({ type: "heading", attrs: { level: 1 } }),
      doc({ type: "paragraph", html: "<script>bad</script>" }),
      { ...doc(), extra: 1 },
    ])
      reject(value);
  });
  it("preserves markup-looking text as data, not executable markup", () => {
    const value = doc(paragraph(text('<script>alert(1)</script><img onerror="alert(1)">')));
    expect(blogDocumentSchema.parse(value)).toEqual(value);
  });
  it("rejects unknown marks, duplicates and active attributes", () => {
    for (const marks of [
      [{ type: "custom" }],
      [{ type: "bold" }, { type: "bold" }],
      [{ type: "bold", attrs: { style: "color:red" } }],
      [{ type: "code" }, { type: "bold" }],
      [{ type: "link", attrs: { href: "/ok", target: "_blank" } }],
      [{ type: "link", attrs: { href: "/ok", onClick: "bad" } }],
    ])
      reject(doc(paragraph(text("text", marks))));
  });
  it("enforces valid parent/child structure", () => {
    for (const value of [
      doc(text("root")),
      doc(paragraph(paragraph())),
      doc({ type: "bulletList", content: [] }),
      doc({ type: "bulletList", content: [paragraph()] }),
      doc({
        type: "orderedList",
        attrs: { start: 0 },
        content: [{ type: "listItem", content: [paragraph()] }],
      }),
      doc({ type: "listItem", content: [paragraph()] }),
      doc({ type: "blockquote" }),
      doc({ type: "codeBlock", content: [text("bad", [{ type: "bold" }])] }),
    ])
      reject(value);
  });
  it("bounds depth and rejects cyclic graphs", () => {
    let nested: unknown = paragraph(text("deep"));
    for (let i = 0; i < 20; i++) nested = { type: "blockquote", content: [nested] };
    reject(doc(nested));
    const cycle: { type: string; content: unknown[] } = { type: "blockquote", content: [] };
    cycle.content.push(cycle);
    reject(doc(cycle));
  });
  it("bounds root width and total nodes", () => {
    reject(doc(...Array.from({ length: 501 }, () => paragraph())));
    reject(
      doc(
        ...Array.from({ length: 10 }, () =>
          paragraph(...Array.from({ length: 250 }, () => text("x"))),
        ),
      ),
    );
  });
  it("bounds UTF-8 bytes and rejects empty or NUL text", () => {
    reject(doc(paragraph(text("ü".repeat(100_000)))));
    reject(doc(paragraph(text(""))));
    reject(doc(paragraph(text("a\0b"))));
  });
  it("applies the same policy to create, PATCH and TR translation", () => {
    const invalid = doc(paragraph(text("x", [link("javascript:alert(1)")])));
    const authorId = "b0e96bde-a6c6-4a84-9744-62bb16419669";
    expect(
      createBlogPostSchema.safeParse({ authorId, title: "Title", slug: "title", body: invalid })
        .success,
    ).toBe(false);
    expect(updateBlogPostSchema.safeParse({ body: invalid }).success).toBe(false);
    expect(
      blogPostTranslationInputSchema.safeParse({
        title: "Başlık",
        slug: "baslik",
        locale: "tr",
        body: invalid,
      }).success,
    ).toBe(false);
    expect(updateBlogPostSchema.parse({ title: "Kept" })).toEqual({ title: "Kept" });
  });
});
