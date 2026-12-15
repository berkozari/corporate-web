import { describe, expect, it } from "vitest";
import { createFaqSchema, faqTranslationInputSchema } from "../../src/corporate-content.js";
import {
  updateFaqSchema,
  faqListQuerySchema,
  faqTranslationParamsSchema,
} from "../../src/faq-management.js";
const id = "b0e96bde-a6c6-4a84-9744-62bb16419669";
describe("FAQ management contracts", () => {
  it("preserves omitted fields", () =>
    expect(updateFaqSchema.parse({ question: "Updated" })).toEqual({ question: "Updated" }));
  it("preserves false and zero", () =>
    expect(updateFaqSchema.parse({ position: 0, isVisible: false })).toEqual({
      position: 0,
      isVisible: false,
    }));
  it("rejects empty and unknown PATCH fields", () => {
    expect(updateFaqSchema.safeParse({}).success).toBe(false);
    expect(updateFaqSchema.safeParse({ status: "PUBLISHED" }).success).toBe(false);
  });
  it("defaults list query", () =>
    expect(faqListQuerySchema.parse({})).toEqual({
      page: 1,
      limit: 20,
      sortBy: "position",
      sortOrder: "asc",
    }));
  it("parses false filters", () =>
    expect(faqListQuerySchema.parse({ page: "2", isVisible: "false" })).toMatchObject({
      page: 2,
      isVisible: false,
    }));
  it("rejects invalid queries", () => {
    for (const q of [
      { limit: "101" },
      { page: "0" },
      { sortBy: "answer" },
      { isFeatured: "yes" },
      { search: "\0" },
    ])
      expect(faqListQuerySchema.safeParse(q).success).toBe(false);
  });
  it("accepts Turkish translation route only", () => {
    expect(faqTranslationParamsSchema.safeParse({ id, locale: "tr" }).success).toBe(true);
    expect(faqTranslationParamsSchema.safeParse({ id, locale: "en" }).success).toBe(false);
  });
  it("requires valid create fields", () => {
    expect(
      createFaqSchema.safeParse({ question: "What is offered?", answer: "Software" }).success,
    ).toBe(true);
    expect(createFaqSchema.safeParse({ question: "What?" }).success).toBe(false);
  });
  it("validates translation fields", () => {
    expect(
      faqTranslationInputSchema.safeParse({ locale: "tr", question: "Soru", answer: "Cevap" })
        .success,
    ).toBe(true);
    expect(
      faqTranslationInputSchema.safeParse({
        ...{ locale: "tr", question: "Soru", answer: "Cevap" },
        isVisible: true,
      }).success,
    ).toBe(false);
  });
});
