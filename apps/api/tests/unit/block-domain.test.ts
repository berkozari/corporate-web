import { describe, expect, it } from "vitest";
import {
  PAGE_BLOCK_TYPES,
  MAX_BLOCK_POSITION,
  MAX_BLOCK_SCHEMA_VERSION,
  MAX_BLOCK_DATA_BYTES,
  MAX_BLOCKS_PER_PAGE,
  isPageBlockType,
  isBlockPosition,
  isBlockSchemaVersion,
  canWritePageBlocks,
} from "../../src/modules/page-builder/block-domain.js";

describe("page block domain", () => {
  it("defines nine distinct block types", () => {
    expect(PAGE_BLOCK_TYPES).toHaveLength(9);
    expect(new Set(PAGE_BLOCK_TYPES).size).toBe(9);
    for (const type of PAGE_BLOCK_TYPES) expect(isPageBlockType(type)).toBe(true);
  });
  it.each(["hero", "UNKNOWN", "", null, 1, {}])("rejects invalid type %j", (value) => {
    expect(isPageBlockType(value)).toBe(false);
  });
  it.each([0, 1, MAX_BLOCK_POSITION])("accepts position %s", (value) => {
    expect(isBlockPosition(value)).toBe(true);
  });
  it.each([-1, 1.5, MAX_BLOCK_POSITION + 1, NaN, Infinity, "0", null])(
    "rejects position %s",
    (value) => {
      expect(isBlockPosition(value)).toBe(false);
    },
  );
  it.each([1, MAX_BLOCK_SCHEMA_VERSION])("accepts version %s", (value) => {
    expect(isBlockSchemaVersion(value)).toBe(true);
  });
  it.each([0, -1, 1.5, MAX_BLOCK_SCHEMA_VERSION + 1, "1", null])("rejects version %s", (value) => {
    expect(isBlockSchemaVersion(value)).toBe(false);
  });
  it("defines bounded payload and future collection limits", () => {
    expect(MAX_BLOCK_DATA_BYTES).toBe(65_536);
    expect(MAX_BLOCKS_PER_PAGE).toBe(100);
  });
  it("allows changes only on draft pages", () => {
    expect(canWritePageBlocks("DRAFT")).toBe(true);
    expect(canWritePageBlocks("PUBLISHED")).toBe(false);
  });
});
