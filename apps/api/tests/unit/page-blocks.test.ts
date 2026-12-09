import { describe, expect, it } from "vitest";
import {
  PAGE_BLOCK_REGISTRY,
  PAGE_BLOCK_DATA_LIMIT,
  pageBlockTypeSchema,
  pageBlockContentSchema,
  createDefaultPageBlock,
  isBlockLink,
  isBlockText,
  fitsPageBlockData,
} from "@corporate-web/contracts";
import {
  PAGE_BLOCK_TYPES,
  MAX_BLOCK_DATA_BYTES,
} from "../../src/modules/page-builder/block-domain.js";

const id = "550e8400-e29b-41d4-a716-446655440000";
const valid = (type: string, data: unknown) =>
  pageBlockContentSchema.safeParse({ type, schemaVersion: 1, data }).success;

describe("page block registry", () => {
  it("matches the domain type list and storage budget", () => {
    expect(pageBlockTypeSchema.options).toEqual([...PAGE_BLOCK_TYPES]);
    expect(Object.keys(PAGE_BLOCK_REGISTRY)).toEqual([...PAGE_BLOCK_TYPES]);
    expect(PAGE_BLOCK_DATA_LIMIT).toBe(MAX_BLOCK_DATA_BYTES);
  });
  it.each(PAGE_BLOCK_TYPES)("creates valid fresh defaults for %s", (type) => {
    const first = createDefaultPageBlock(type);
    const second = createDefaultPageBlock(type);
    expect(first.type).toBe(type);
    expect(first.schemaVersion).toBe(1);
    expect(first).toEqual(second);
    expect(first.data).not.toBe(second.data);
    expect(pageBlockContentSchema.safeParse(first).success).toBe(true);
  });
  it.each(PAGE_BLOCK_TYPES)("rejects unsupported versions for %s", (type) => {
    expect(
      pageBlockContentSchema.safeParse({ ...createDefaultPageBlock(type), schemaVersion: 2 })
        .success,
    ).toBe(false);
  });
  it.each(PAGE_BLOCK_TYPES)("rejects unknown data fields for %s", (type) => {
    const block = createDefaultPageBlock(type);
    expect(valid(type, { ...block.data, unexpected: true })).toBe(false);
  });
  it("rejects mismatched type, unknown type and server-owned fields", () => {
    expect(valid("IMAGE", { size: "MD" })).toBe(false);
    expect(valid("UNKNOWN", {})).toBe(false);
    expect(
      pageBlockContentSchema.safeParse({ ...createDefaultPageBlock("SPACER"), id }).success,
    ).toBe(false);
  });
  it("validates media UUID and normalizes case", () => {
    const block = pageBlockContentSchema.parse({
      type: "IMAGE",
      schemaVersion: 1,
      data: { mediaId: id.toUpperCase(), altText: "", caption: "" },
    });
    if (block.type !== "IMAGE") throw new Error("Unexpected type");
    expect(block.data.mediaId).toBe(id);
    expect(
      valid("IMAGE", { mediaId: "https://example.com/image.png", altText: "", caption: "" }),
    ).toBe(false);
  });
  it("rejects duplicate gallery UUIDs after normalization", () => {
    expect(
      valid("GALLERY", {
        columns: 3,
        images: [id, id.toUpperCase()].map((mediaId) => ({ mediaId, altText: "", caption: "" })),
      }),
    ).toBe(false);
  });
  it("rejects nested unknown fields and gallery overflow", () => {
    expect(
      valid("HERO", {
        title: "",
        description: "",
        mediaId: null,
        button: { label: "Go", href: "/about", target: "_blank" },
      }),
    ).toBe(false);
    expect(
      valid("GALLERY", {
        columns: 3,
        images: Array.from({ length: 21 }, () => ({ mediaId: id, altText: "", caption: "" })),
      }),
    ).toBe(false);
  });
  it("rejects oversized combined rich text even with valid individual sections", () => {
    expect(
      valid("RICH_TEXT", {
        sections: Array.from({ length: 4 }, () => ({
          kind: "PARAGRAPH",
          text: "ş".repeat(10_000),
        })),
      }),
    ).toBe(false);
  });
  it.each(["/", "/about-us", "/services/web/", "https://example.com/contact?q=1"])(
    "allows safe link %s",
    (url) => expect(isBlockLink(url)).toBe(true),
  );
  it.each([
    "//evil.example",
    "javascript:alert(1)",
    "data:text/html,x",
    "http://example.com",
    "https://user:pass@example.com",
    "/a/../b",
    "/%2f%2fevil",
    "/a\\b",
    " https://example.com",
    "https:///example.com",
    "/a\n",
  ])("rejects unsafe link %j", (url) => expect(isBlockLink(url)).toBe(false));
  it("rejects NUL and lone surrogates but accepts Unicode", () => {
    expect(isBlockText("Türkçe 😀")).toBe(true);
    expect(isBlockText(String.fromCharCode(0))).toBe(false);
    expect(isBlockText(String.fromCharCode(0xd800))).toBe(false);
    expect(isBlockText(String.fromCharCode(0xdc00))).toBe(false);
  });
  it("accounts for UTF-8 bytes and JSON separators", () => {
    expect(fitsPageBlockData({ text: "a".repeat(65000) })).toBe(true);
    expect(fitsPageBlockData({ text: "😀".repeat(16384) })).toBe(false);
    expect(fitsPageBlockData({ text: ":".repeat(40000) })).toBe(false);
  });
});
