import { describe, expect, it } from "vitest";
import {
  createDefaultPageBlock,
  getBlockMediaIds,
  reorderPageBlocksSchema,
  updatePageBlockSchema,
  blockIdParamsSchema,
  pageBlockResponseSchema,
} from "@corporate-web/contracts";
import { serializeBlock } from "../../src/controllers/block.controller.js";

const a = "550e8400-e29b-41d4-a716-446655440001";
const b = "550e8400-e29b-41d4-a716-446655440002";
const c = "550e8400-e29b-41d4-a716-446655440003";
const content = createDefaultPageBlock("SPACER");
describe("block HTTP contracts", () => {
  it("accepts a full permutation", () =>
    expect(
      reorderPageBlocksSchema.parse({ expectedBlockIds: [a, b], blockIds: [b, a] }).blockIds,
    ).toEqual([b, a]));
  it("accepts an empty page order", () =>
    expect(reorderPageBlocksSchema.safeParse({ expectedBlockIds: [], blockIds: [] }).success).toBe(
      true,
    ));
  it.each([
    { expectedBlockIds: [a, b], blockIds: [a, a] },
    { expectedBlockIds: [a, b], blockIds: [a, c] },
    { expectedBlockIds: [a, b], blockIds: [a] },
    { expectedBlockIds: [a, a.toUpperCase()], blockIds: [a, b] },
    { expectedBlockIds: [a], blockIds: [a], position: 0 },
    { expectedBlockIds: ["bad"], blockIds: ["bad"] },
  ])("rejects invalid order", (input) =>
    expect(reorderPageBlocksSchema.safeParse(input).success).toBe(false),
  );
  it("normalizes route IDs", () =>
    expect(blockIdParamsSchema.parse({ pageId: a.toUpperCase(), blockId: b })).toEqual({
      pageId: a,
      blockId: b,
    }));
  it("rejects mass assignment", () =>
    expect(updatePageBlockSchema.safeParse({ isEnabled: false, position: 0 }).success).toBe(false));
  it("accepts false visibility", () =>
    expect(updatePageBlockSchema.parse({ isEnabled: false })).toEqual({ isEnabled: false }));
  it("allows empty image draft", () =>
    expect(getBlockMediaIds(createDefaultPageBlock("IMAGE"))).toEqual([]));
  it.each(["HERO", "IMAGE"] as const)("extracts media from %s", (type) => {
    const value =
      type === "HERO"
        ? {
            type,
            schemaVersion: 1 as const,
            data: { title: "", description: "", mediaId: a, button: null },
          }
        : { type, schemaVersion: 1 as const, data: { mediaId: a, altText: "", caption: "" } };
    expect(getBlockMediaIds(value)).toEqual([a]);
  });
  it("extracts gallery media", () =>
    expect(
      getBlockMediaIds({
        type: "GALLERY",
        schemaVersion: 1,
        data: { images: [{ mediaId: a, altText: "", caption: "" }], columns: 3 },
      }),
    ).toEqual([a]));
  it("deduplicates feature media", () =>
    expect(
      getBlockMediaIds({
        type: "FEATURES",
        schemaVersion: 1,
        data: {
          title: "",
          items: [
            { title: "", description: "", mediaId: a },
            { title: "", description: "", mediaId: a },
          ],
        },
      }),
    ).toEqual([a]));
  it("serializes response with ISO dates and nested content", () => {
    const result = serializeBlock({
      ...content,
      id: a,
      pageId: b,
      position: 0,
      isEnabled: true,
      createdAt: new Date(0),
      updatedAt: new Date(0),
    });
    expect(pageBlockResponseSchema.parse({ success: true, data: result }).data.content).toEqual(
      content,
    );
  });
});
