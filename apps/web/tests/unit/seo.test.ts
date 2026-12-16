import { describe, it, expect } from "vitest";
import {
  seoOrigin,
  seoUrl,
  languageUrls,
  serializeJsonLd,
  renderSitemap,
  robotsText,
} from "../../src/features/seo/seo";
const origin = "https://example.test";
describe("public SEO helpers", () => {
  it("validates the configured origin", () => {
    expect(seoOrigin(origin)).toBe(origin);
    for (const bad of [
      "https://user@example.test",
      "https://example.test/path",
      "ftp://example.test",
      "https://example.test/?q=1",
    ])
      expect(() => seoOrigin(bad)).toThrow();
  });
  it("rejects paths outside localized public routes", () => {
    for (const path of ["//evil.test/en", "/admin", "/en/../admin", "/en/blog?q=x"])
      expect(() => seoUrl(path, origin)).toThrow();
  });
  it("uses only observed locales and English x-default", () => {
    expect(languageUrls({ tr: "/tr/hakkimizda" }, origin)).toEqual({
      tr: origin + "/tr/hakkimizda",
    });
    expect(languageUrls({ en: "/en/about", tr: "/tr/hakkimizda" }, origin)["x-default"]).toBe(
      origin + "/en/about",
    );
  });
  it("escapes script closing tags without changing JSON data", () => {
    const value = { name: "</script><script>alert(1)</script>" };
    const json = serializeJsonLd(value);
    expect(json).not.toContain("<");
    expect(JSON.parse(json)).toEqual(value);
  });
  it("creates unique canonical XML entries and real alternates", () => {
    const pair = { en: "/en/about", tr: "/tr/hakkimizda" };
    const text = renderSitemap([pair, pair, { tr: "/tr/tek" }], origin);
    expect(text.match(/<loc>/g)).toHaveLength(3);
    expect(text).toContain('hreflang="tr" href="https://example.test/tr/hakkimizda"');
    expect(text).not.toContain("/en/tek");
  });
  it("rejects conflicting alternate pairs", () => {
    expect(() =>
      renderSitemap(
        [
          { en: "/en/about", tr: "/tr/a" },
          { en: "/en/about", tr: "/tr/b" },
        ],
        origin,
      ),
    ).toThrow();
  });
  it("requires opt-in for crawler discovery", () => {
    expect(robotsText(origin, false)).toContain("Disallow: /");
    expect(robotsText(origin, true)).toContain("Sitemap: https://example.test/sitemap.xml");
  });
});
