import { describe, expect, it } from "vitest";
import {
  createTestimonialSchema,
  testimonialTranslationInputSchema,
} from "../../src/corporate-content.js";
import {
  updateTestimonialSchema,
  testimonialListQuerySchema,
  testimonialTranslationParamsSchema,
} from "../../src/testimonial-management.js";
const id = "b0e96bde-a6c6-4a84-9744-62bb16419669";
describe("testimonial management contracts", () => {
  it("preserves omitted fields", () =>
    expect(updateTestimonialSchema.parse({ authorName: "Updated" })).toEqual({
      authorName: "Updated",
    }));
  it("preserves false and zero", () =>
    expect(updateTestimonialSchema.parse({ position: 0, isVisible: false })).toEqual({
      position: 0,
      isVisible: false,
    }));
  it("rejects empty and unknown PATCH fields", () => {
    expect(updateTestimonialSchema.safeParse({}).success).toBe(false);
    expect(updateTestimonialSchema.safeParse({ status: "PUBLISHED" }).success).toBe(false);
  });
  it("defaults list query", () =>
    expect(testimonialListQuerySchema.parse({})).toEqual({
      page: 1,
      limit: 20,
      sortBy: "position",
      sortOrder: "asc",
    }));
  it("parses false filters", () =>
    expect(testimonialListQuerySchema.parse({ page: "2", isVisible: "false" })).toMatchObject({
      page: 2,
      isVisible: false,
    }));
  it("rejects invalid queries", () => {
    for (const q of [
      { limit: "101" },
      { page: "0" },
      { sortBy: "quote" },
      { isFeatured: "yes" },
      { search: "\0" },
    ])
      expect(testimonialListQuerySchema.safeParse(q).success).toBe(false);
  });
  it("accepts Turkish translation route only", () => {
    expect(testimonialTranslationParamsSchema.safeParse({ id, locale: "tr" }).success).toBe(true);
    expect(testimonialTranslationParamsSchema.safeParse({ id, locale: "en" }).success).toBe(false);
  });
  it("requires valid create fields", () => {
    expect(
      createTestimonialSchema.safeParse({ authorName: "Ada", quote: "Excellent" }).success,
    ).toBe(true);
    expect(createTestimonialSchema.safeParse({ authorName: "Ada" }).success).toBe(false);
  });
  it("validates translation fields", () => {
    expect(
      testimonialTranslationInputSchema.safeParse({ locale: "tr", quote: "Harika" }).success,
    ).toBe(true);
    expect(
      testimonialTranslationInputSchema.safeParse({
        ...{ locale: "tr", quote: "Harika" },
        isVisible: true,
      }).success,
    ).toBe(false);
  });
  it("validates client relation updates and filters", () => {
    expect(updateTestimonialSchema.parse({ clientId: null })).toEqual({ clientId: null });
    expect(updateTestimonialSchema.safeParse({ clientId: "bad" }).success).toBe(false);
    expect(testimonialListQuerySchema.safeParse({ clientId: id }).success).toBe(true);
    expect(
      testimonialTranslationInputSchema.safeParse({
        ...{ locale: "tr", quote: "Harika" },
        authorName: "Other",
      }).success,
    ).toBe(false);
  });
});
