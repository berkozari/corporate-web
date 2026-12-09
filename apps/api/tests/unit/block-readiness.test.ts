import { describe, expect, it } from "vitest";
import {
  createDefaultPageBlock,
  isPageBlockReady,
  pageBlockContentSchema,
} from "@corporate-web/contracts";
import { blockMediaOwnerKey } from "../../src/modules/page-builder/block-media.js";
const id = "550e8400-e29b-41d4-a716-446655440001";
describe("publication readiness", () => {
  it.each([
    "HERO",
    "RICH_TEXT",
    "IMAGE",
    "GALLERY",
    "FEATURES",
    "CTA",
    "FAQ",
    "STATISTICS",
  ] as const)("allows an incomplete %s draft but not publication", (type) => {
    const content = createDefaultPageBlock(type);
    expect(pageBlockContentSchema.safeParse(content).success).toBe(true);
    expect(isPageBlockReady(content)).toBe(false);
  });
  it.each([
    { type: "HERO", data: { title: "Welcome", description: "", mediaId: null, button: null } },
    { type: "RICH_TEXT", data: { sections: [{ kind: "PARAGRAPH", text: "Hello" }] } },
    { type: "IMAGE", data: { mediaId: id, altText: "", caption: "" } },
    { type: "GALLERY", data: { images: [{ mediaId: id, altText: "", caption: "" }], columns: 3 } },
    {
      type: "FEATURES",
      data: { title: "", items: [{ title: "Service", description: "Details", mediaId: null }] },
    },
    {
      type: "CTA",
      data: { title: "Contact", description: "", button: { label: "Contact", href: "/contact" } },
    },
    { type: "FAQ", data: { title: "", items: [{ question: "Why?", answer: "Because." }] } },
    { type: "STATISTICS", data: { title: "", items: [{ value: "0", label: "Incidents" }] } },
    { type: "SPACER", data: { size: "MD" } },
  ])("accepts a complete $type", (value) =>
    expect(isPageBlockReady(pageBlockContentSchema.parse({ ...value, schemaVersion: 1 }))).toBe(
      true,
    ),
  );
  it("rejects whitespace-only heading", () =>
    expect(
      isPageBlockReady(
        pageBlockContentSchema.parse({
          type: "HERO",
          schemaVersion: 1,
          data: { title: "  ", description: "", mediaId: null, button: null },
        }),
      ),
    ).toBe(false));
  it("canonicalizes block owner keys", () =>
    expect(blockMediaOwnerKey(id.toUpperCase(), id)).toBe(`page:${id}:block:${id}`));
});
