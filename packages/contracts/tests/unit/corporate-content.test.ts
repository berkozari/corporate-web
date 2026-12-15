import { describe, expect, it } from "vitest";
import * as contracts from "../../src/corporate-content.js";

const id = "9c570e66-8a7e-4b5b-8f71-6ab55d342121";
const examples = [
  {
    name: "Service",
    create: contracts.createServiceSchema,
    translation: contracts.serviceTranslationInputSchema,
    input: { title: "Sample content", slug: "example-slug" },
    translated: { title: "Türkçe içerik", slug: "ornek-icerik" },
  },
  {
    name: "Client",
    create: contracts.createClientSchema,
    translation: contracts.clientTranslationInputSchema,
    input: { name: "Sample content" },
    translated: { name: "Türkçe içerik" },
  },
  {
    name: "Project",
    create: contracts.createProjectSchema,
    translation: contracts.projectTranslationInputSchema,
    input: { title: "Sample content", slug: "example-slug" },
    translated: { title: "Türkçe içerik", slug: "ornek-icerik" },
  },
  {
    name: "CaseStudy",
    create: contracts.createCaseStudySchema,
    translation: contracts.caseStudyTranslationInputSchema,
    input: { title: "Sample content", slug: "example-slug", projectId: id },
    translated: { title: "Türkçe içerik", slug: "ornek-icerik" },
  },
  {
    name: "TeamMember",
    create: contracts.createTeamMemberSchema,
    translation: contracts.teamMemberTranslationInputSchema,
    input: { role: "Sample content", name: "Sample content" },
    translated: { role: "Türkçe içerik" },
  },
  {
    name: "Faq",
    create: contracts.createFaqSchema,
    translation: contracts.faqTranslationInputSchema,
    input: { question: "Sample content", answer: "Sample content" },
    translated: { question: "Türkçe içerik", answer: "Türkçe içerik" },
  },
  {
    name: "Testimonial",
    create: contracts.createTestimonialSchema,
    translation: contracts.testimonialTranslationInputSchema,
    input: { quote: "Sample content", authorName: "Sample content" },
    translated: { quote: "Türkçe içerik" },
  },
];

describe("corporate content foundation", () => {
  for (const item of examples) {
    it(`${item.name}: editorial defaults and strict input`, () => {
      const result = item.create.parse(item.input);
      expect(result).toMatchObject({ position: 0, isVisible: false, isFeatured: false });
      expect(item.create.safeParse({ ...item.input, position: -1 }).success).toBe(false);
      expect(item.create.safeParse({ ...item.input, publishedAt: null }).success).toBe(false);
    });
    it(`${item.name}: only Turkish translation`, () => {
      expect(item.translation.safeParse({ ...item.translated, locale: "tr" }).success).toBe(true);
      expect(item.translation.safeParse({ ...item.translated, locale: "en" }).success).toBe(false);
    });
  }
  it("rejects malformed slugs, blank labels and null characters", () => {
    for (const slug of ["", "Upper", "two--words", "a/b", "valid\n"]) {
      expect(contracts.corporateContentSlugSchema.safeParse(slug).success).toBe(false);
    }
    expect(contracts.createServiceSchema.safeParse({ title: "   ", slug: "ok" }).success).toBe(
      false,
    );
    expect(
      contracts.createServiceSchema.safeParse({ title: "ok", slug: "ok", body: "a\0b" }).success,
    ).toBe(false);
  });
  it("requires a project for case studies and rejects invalid client IDs", () => {
    expect(
      contracts.createCaseStudySchema.safeParse({ title: "Study", slug: "study" }).success,
    ).toBe(false);
    expect(
      contracts.createProjectSchema.safeParse({
        title: "Project",
        slug: "project",
        clientId: "bad",
      }).success,
    ).toBe(false);
  });
  it("requires nonblank FAQ answers and testimonials", () => {
    expect(contracts.createFaqSchema.safeParse({ question: "Question", answer: " " }).success).toBe(
      false,
    );
    expect(
      contracts.createTestimonialSchema.safeParse({ authorName: "Name", quote: "" }).success,
    ).toBe(false);
  });
  it("enforces size and integer limits", () => {
    expect(
      contracts.createServiceSchema.safeParse({ title: "ok", slug: "ok", body: "x".repeat(100001) })
        .success,
    ).toBe(false);
    expect(
      contracts.corporateContentEditorialSchema.safeParse({ position: 2147483648 }).success,
    ).toBe(false);
  });
});
