import { describe, expect, it } from "vitest";
import {
  fitsPageBlockData,
  isBlockLink,
  isBlockText,
  PAGE_BLOCK_DATA_LIMIT,
} from "../../src/block-policy.js";
import { isPageBlockReady } from "../../src/block-readiness.js";
import { createDefaultPageBlock, pageBlockContentSchema } from "../../src/page-blocks.js";

describe("source block safety policy", () => {
  it.each(["", "Türkçe", "😀"])("accepts valid text %s", (text) =>
    expect(isBlockText(text)).toBe(true),
  );
  it.each(["\u0000", "\ud800", "\udfff"])("rejects invalid Unicode %s", (text) =>
    expect(isBlockText(text)).toBe(false),
  );
  it.each(["/", "/en/about-us", "https://example.invalid/path?q=1#x"])(
    "accepts safe link %s",
    (link) => expect(isBlockLink(link)).toBe(true),
  );
  it.each([
    "",
    "//example.invalid",
    "/../secret",
    "/path?q=1",
    "http://example.invalid",
    "javascript:alert(1)",
    "https://user:pass@example.invalid",
    "https://[invalid",
    "https:///example.invalid",
    "/white space",
    "/back\\slash",
    "/\u0000",
    "/" + "a".repeat(2048),
  ])("rejects unsafe link %s", (link) => expect(isBlockLink(link)).toBe(false));
  it("counts bytes conservatively for ASCII and multibyte JSON", () => {
    expect(fitsPageBlockData({ value: "a".repeat(PAGE_BLOCK_DATA_LIMIT - 13) })).toBe(true);
    expect(fitsPageBlockData({ value: "a".repeat(PAGE_BLOCK_DATA_LIMIT) })).toBe(false);
    expect(fitsPageBlockData({ value: "😀".repeat(17000) })).toBe(false);
    expect(fitsPageBlockData({ value: "ğ中😀", nested: [1, 2] })).toBe(true);
  });
});

describe("source block publication readiness", () => {
  it.each([
    "HERO",
    "RICH_TEXT",
    "IMAGE",
    "GALLERY",
    "FEATURES",
    "CTA",
    "FAQ",
    "STATISTICS",
  ] as const)("does not publish incomplete %s defaults", (kind) =>
    expect(isPageBlockReady(createDefaultPageBlock(kind))).toBe(false),
  );
  it.each([
    { type: "HERO", data: { title: "Title", description: "", mediaId: null, button: null } },
    { type: "RICH_TEXT", data: { sections: [{ kind: "PARAGRAPH", text: "Body" }] } },
    {
      type: "FEATURES",
      data: { title: "", items: [{ title: "A", description: "B", mediaId: null }] },
    },
    {
      type: "CTA",
      data: { title: "Contact", description: "", button: { label: "Go", href: "/en/contact" } },
    },
    { type: "FAQ", data: { title: "", items: [{ question: "Why?", answer: "Because" }] } },
    { type: "STATISTICS", data: { title: "", items: [{ value: "0", label: "Errors" }] } },
    {
      type: "IMAGE",
      data: { mediaId: "550e8400-e29b-41d4-a716-446655440000", altText: "", caption: "" },
    },
    {
      type: "GALLERY",
      data: {
        images: [{ mediaId: "550e8400-e29b-41d4-a716-446655440000", altText: "", caption: "" }],
        columns: 3,
      },
    },
    { type: "SPACER", data: { size: "MD" } },
  ])("accepts complete $type", (value) =>
    expect(isPageBlockReady(pageBlockContentSchema.parse({ ...value, schemaVersion: 1 }))).toBe(
      true,
    ),
  );
  it("rejects structurally valid but whitespace-only rich text", () => {
    expect(
      isPageBlockReady(
        pageBlockContentSchema.parse({
          type: "RICH_TEXT",
          schemaVersion: 1,
          data: { sections: [{ kind: "PARAGRAPH", text: "  " }] },
        }),
      ),
    ).toBe(false);
  });
});
