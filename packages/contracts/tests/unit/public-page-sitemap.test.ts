import { describe, it, expect } from "vitest";
import { publicPageSitemapResponseSchema } from "../../src/public-pages.js";
describe("public page sitemap contract", () => {
  it("allows real single-language and bilingual public slugs", () => {
    expect(
      publicPageSitemapResponseSchema.safeParse({
        success: true,
        data: [
          { en: "about", tr: "hakkimizda" },
          { en: null, tr: "tek" },
        ],
      }).success,
    ).toBe(true);
  });
  it("rejects empty pairs, private fields, and unsafe slugs", () => {
    for (const entry of [
      { en: null, tr: null },
      { en: "../admin", tr: null },
      { en: "about", tr: null, id: "private" },
    ])
      expect(
        publicPageSitemapResponseSchema.safeParse({ success: true, data: [entry] }).success,
      ).toBe(false);
  });
  it("bounds CMS discovery", () => {
    expect(
      publicPageSitemapResponseSchema.safeParse({
        success: true,
        data: Array.from({ length: 201 }, () => ({ en: "about", tr: null })),
      }).success,
    ).toBe(false);
  });
});
