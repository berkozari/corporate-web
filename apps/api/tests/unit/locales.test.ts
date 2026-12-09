import { describe, expect, it } from "vitest";
import {
  DEFAULT_SITE_LOCALE,
  SITE_LOCALES,
  SITE_LOCALE_LABELS,
  isSiteLocale,
  siteLocaleSchema,
} from "@corporate-web/contracts";

describe("site locale configuration", () => {
  it("defines English and Turkish as supported locales", () => {
    expect(SITE_LOCALES).toEqual(["en", "tr"]);
  });

  it("uses English as the default locale", () => {
    expect(DEFAULT_SITE_LOCALE).toBe("en");
    expect(SITE_LOCALES).toContain(DEFAULT_SITE_LOCALE);
  });

  it("defines a native label for every locale", () => {
    expect(Object.keys(SITE_LOCALE_LABELS).sort()).toEqual([...SITE_LOCALES].sort());

    expect(SITE_LOCALE_LABELS.en).toBe("English");
    expect(SITE_LOCALE_LABELS.tr).toBe("Türkçe");
  });

  it.each(["en", "tr"])("accepts %s", (locale) => {
    expect(siteLocaleSchema.parse(locale)).toBe(locale);
    expect(isSiteLocale(locale)).toBe(true);
  });

  it.each([
    "",
    "EN",
    "TR",
    "en-US",
    "tr-TR",
    "de",
    "fr",
    " en",
    "tr ",
    "../en",
    null,
    undefined,
    123,
    {},
    [],
  ])("rejects unsupported locale %j", (locale) => {
    expect(siteLocaleSchema.safeParse(locale).success).toBe(false);
    expect(isSiteLocale(locale)).toBe(false);
  });
});
