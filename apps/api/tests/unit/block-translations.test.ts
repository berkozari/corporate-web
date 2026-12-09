import { describe, expect, it } from "vitest";
import {
  blockTranslationInputSchema,
  blockTranslationParamsSchema,
  createDefaultPageBlock,
} from "@corporate-web/contracts";
import {
  blockMediaOwnerKey,
  translatedBlockMediaOwnerKey,
} from "../../src/modules/page-builder/block-media.js";

const id = "550e8400-e29b-41d4-a716-446655440000";

describe("block translation contracts", () => {
  it.each([
    "HERO",
    "RICH_TEXT",
    "IMAGE",
    "GALLERY",
    "FEATURES",
    "CTA",
    "FAQ",
    "STATISTICS",
    "SPACER",
  ] as const)("supports %s", (type) => {
    const content = createDefaultPageBlock(type);

    expect(blockTranslationInputSchema.parse(content)).toEqual(content);
  });

  it.each(["en", "de", "TR", "tr-TR"])("rejects unsupported locale %s", (locale) => {
    expect(
      blockTranslationParamsSchema.safeParse({
        pageId: id,
        blockId: id,
        locale,
      }).success,
    ).toBe(false);
  });

  it("accepts canonical Turkish locale", () => {
    expect(
      blockTranslationParamsSchema.parse({
        pageId: id,
        blockId: id,
        locale: "tr",
      }).locale,
    ).toBe("tr");
  });

  it("rejects structural overrides", () => {
    expect(
      blockTranslationInputSchema.safeParse({
        ...createDefaultPageBlock("SPACER"),
        position: 3,
        isEnabled: false,
      }).success,
    ).toBe(false);
  });

  it("isolates localized media owner keys", () => {
    const original = blockMediaOwnerKey(id, id);
    const translated = translatedBlockMediaOwnerKey(id.toUpperCase(), id, "tr");

    expect(translated).toBe(`${original}:locale:tr`);
    expect(translated).not.toBe(original);
  });
});
