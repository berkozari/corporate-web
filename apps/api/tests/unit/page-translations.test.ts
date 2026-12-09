import { describe, expect, it } from "vitest";
import {
  DEFAULT_SITE_LOCALE,
  SITE_LOCALES,
  pageTranslationInputSchema,
  translationLocaleSchema,
} from "@corporate-web/contracts";

const valid = {
  title: "Hakkımızda",
  slug: "hakkimizda",
  body: "Şirketimiz hakkında bilgiler.",
  seoTitle: "Hakkımızda",
  seoDescription: null,
};

describe("page translation contracts", () => {
  it("accepts valid translated content", () => {
    expect(pageTranslationInputSchema.parse(valid)).toEqual(valid);
  });

  it("accepts empty draft body and null SEO fields", () => {
    expect(
      pageTranslationInputSchema.safeParse({
        ...valid,
        body: "",
        seoTitle: null,
        seoDescription: null,
      }).success,
    ).toBe(true);
  });

  it("normalizes surrounding title whitespace", () => {
    expect(
      pageTranslationInputSchema.parse({
        ...valid,
        title: "  Hakkımızda  ",
      }).title,
    ).toBe("Hakkımızda");
  });

  it("requires all replacement fields", () => {
    expect(
      pageTranslationInputSchema.safeParse({
        title: "Hakkımızda",
      }).success,
    ).toBe(false);
  });

  it.each(["", "   ", "a".repeat(256), "test" + String.fromCharCode(0)])(
    "rejects invalid title %j",
    (title) => {
      expect(
        pageTranslationInputSchema.safeParse({
          ...valid,
          title,
        }).success,
      ).toBe(false);
    },
  );

  it.each(["", "Invalid Slug", "admin", "api", "../test", "hakkımızda", "x".repeat(151)])(
    "rejects invalid or reserved slug %j",
    (slug) => {
      expect(
        pageTranslationInputSchema.safeParse({
          ...valid,
          slug,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects oversized body", () => {
    expect(
      pageTranslationInputSchema.safeParse({
        ...valid,
        body: "x".repeat(100001),
      }).success,
    ).toBe(false);
  });

  it("rejects NUL characters", () => {
    expect(
      pageTranslationInputSchema.safeParse({
        ...valid,
        body: "test" + String.fromCharCode(0),
      }).success,
    ).toBe(false);
  });

  it("enforces SEO field limits", () => {
    expect(
      pageTranslationInputSchema.safeParse({
        ...valid,
        seoTitle: "x".repeat(256),
      }).success,
    ).toBe(false);

    expect(
      pageTranslationInputSchema.safeParse({
        ...valid,
        seoDescription: "x".repeat(501),
      }).success,
    ).toBe(false);
  });

  it("rejects control characters in SEO text", () => {
    expect(
      pageTranslationInputSchema.safeParse({
        ...valid,
        seoTitle: "first\nsecond",
      }).success,
    ).toBe(false);
  });

  it("rejects unknown and protected fields", () => {
    expect(
      pageTranslationInputSchema.safeParse({
        ...valid,
        status: "PUBLISHED",
      }).success,
    ).toBe(false);

    expect(
      pageTranslationInputSchema.safeParse({
        ...valid,
        locale: "en",
      }).success,
    ).toBe(false);
  });

  it("matches supported non-default locales", () => {
    const accepted = SITE_LOCALES.filter(
      (locale) => translationLocaleSchema.safeParse(locale).success,
    );

    expect(accepted).toEqual(SITE_LOCALES.filter((locale) => locale !== DEFAULT_SITE_LOCALE));
  });

  it.each(["en", "de", "TR", "tr-TR", "", null])(
    "rejects unsupported translation locale %j",
    (locale) => {
      expect(translationLocaleSchema.safeParse(locale).success).toBe(false);
    },
  );
});
