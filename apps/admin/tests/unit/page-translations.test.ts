import { describe, expect, it } from "vitest";
import type { PageTranslationData } from "@corporate-web/contracts";
import {
  buildTranslationInput,
  changeTranslationTitle,
  isTranslationDirty,
  translationValues,
} from "@/features/pages/utils/page-translations";

const row: PageTranslationData = {
  pageId: "550e8400-e29b-41d4-a716-446655440000",
  locale: "tr",
  title: "Hakkımızda",
  slug: "hakkimizda",
  body: "Şirketimiz hakkında bilgiler.",
  seoTitle: null,
  seoDescription: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("page translation form utilities", () => {
  it("creates an empty translation form", () => {
    expect(translationValues(null)).toEqual({
      title: "",
      slug: "",
      body: "",
      seoTitle: "",
      seoDescription: "",
    });
  });

  it("maps nullable SEO values to empty fields", () => {
    const values = translationValues(row);

    expect(values.title).toBe(row.title);
    expect(values.seoTitle).toBe("");
    expect(values.seoDescription).toBe("");
  });

  it("converts empty SEO fields to null", () => {
    const input = buildTranslationInput({
      ...translationValues(row),
      seoTitle: "   ",
    });

    expect(input.seoTitle).toBeNull();
    expect(input.seoDescription).toBeNull();
  });

  it("generates canonical Turkish slugs", () => {
    const values = changeTranslationTitle(translationValues(null), "Şirketimiz Hakkında", true);

    expect(values.slug).toBe("sirketimiz-hakkinda");
  });

  it("preserves manually edited slugs", () => {
    const values = changeTranslationTitle(translationValues(row), "Updated title", false);

    expect(values.slug).toBe("hakkimizda");
  });

  it("clears an automatically generated slug with an empty title", () => {
    const values = changeTranslationTitle(translationValues(row), "", true);

    expect(values.slug).toBe("");
  });

  it("detects unchanged translation values", () => {
    expect(isTranslationDirty(row, translationValues(row))).toBe(false);
  });

  it("detects changed translation values", () => {
    expect(
      isTranslationDirty(row, {
        ...translationValues(row),
        body: "Updated body",
      }),
    ).toBe(true);
  });

  it("rejects invalid and reserved slugs", () => {
    expect(() =>
      buildTranslationInput({
        ...translationValues(row),
        slug: "admin",
      }),
    ).toThrow();
  });

  it("rejects missing titles", () => {
    expect(() =>
      buildTranslationInput({
        ...translationValues(row),
        title: "",
      }),
    ).toThrow();
  });
});
