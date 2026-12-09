import { describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import {
  createPageSchema,
  updatePageSchema,
  pageSlugSchema,
  pageSlugAvailabilityQuerySchema,
  pageSlugAvailabilityResponseSchema,
  pageSlugCandidates,
  slugifyPageTitle,
  RESERVED_PAGE_SLUGS,
} from "@corporate-web/contracts";
import { getPageSlugAvailability } from "../../src/modules/pages/page-slug.service.js";

describe("Page slug policy", () => {
  it.each([
    ["Şirketimiz Hakkında", "sirketimiz-hakkinda"],
    ["Ürünler & Hizmetler", "urunler-hizmetler"],
    ["İletişim", "iletisim"],
    ["Çözüm Ortaklarımız", "cozum-ortaklarimiz"],
    ["  A --- B !!! 2026 ", "a-b-2026"],
    ["😀 !!!", "page"],
    ["Straße", "strasse"],
    ["Iİıi", "iiii"],
  ])("normalizes %s", (title, expected) => expect(slugifyPageTitle(title)).toBe(expected));
  it("truncates without a trailing hyphen", () => {
    const slug = slugifyPageTitle("a".repeat(149) + "-more");
    expect(slug).toHaveLength(149);
    expect(pageSlugSchema.safeParse(slug).success).toBe(true);
  });
  it("bounds all unique suggestions", () => {
    const candidates = pageSlugCandidates("a".repeat(148) + "-2");
    expect(candidates).toHaveLength(21);
    expect(new Set(candidates).size).toBe(21);
    for (const candidate of candidates)
      expect(pageSlugSchema.safeParse(candidate).success).toBe(true);
  });
  it.each(RESERVED_PAGE_SLUGS)("blocks reserved writes but preserves readable slug %s", (slug) => {
    expect(createPageSchema.safeParse({ title: "Test", slug }).success).toBe(false);
    expect(updatePageSchema.safeParse({ slug }).success).toBe(false);
    expect(pageSlugSchema.safeParse(slug).success).toBe(true);
  });
  it("permits normal slugs and title-only changes", () => {
    expect(createPageSchema.safeParse({ title: "Contact", slug: "contact" }).success).toBe(true);
    expect(updatePageSchema.safeParse({ title: "New title" }).success).toBe(true);
  });
  it.each([
    {},
    { title: "A", slug: "a" },
    { title: " " },
    { slug: "A" },
    { slug: "a", excludePageId: "bad" },
    { slug: "a", extra: true },
    { title: ["a", "b"] },
  ])("rejects malformed availability query %#", (query) =>
    expect(pageSlugAvailabilityQuerySchema.safeParse(query).success).toBe(false),
  );
});

describe("Slug availability", () => {
  it("returns available title-derived slug", async () => {
    const lookup = vi.fn(async () => [] as string[]);
    const result = await getPageSlugAvailability({ title: "About Us" }, lookup);
    expect(result).toEqual({
      slug: "about-us",
      available: true,
      reason: "AVAILABLE",
      suggestion: "about-us",
    });
    expect(
      pageSlugAvailabilityResponseSchema.safeParse({ success: true, data: result }).success,
    ).toBe(true);
    expect(lookup).toHaveBeenCalledTimes(1);
  });
  it("skips taken and reserved candidates", async () => {
    const result = await getPageSlugAvailability({ slug: "admin" }, async () => ["admin-2"]);
    expect(result).toEqual({
      slug: "admin",
      available: false,
      reason: "RESERVED",
      suggestion: "admin-3",
    });
  });
  it("returns first free suffix for taken slug", async () => {
    expect(
      await getPageSlugAvailability({ slug: "about" }, async () => ["about", "about-2"]),
    ).toEqual({ slug: "about", available: false, reason: "TAKEN", suggestion: "about-3" });
  });
  it("returns null after bounded exhaustion", async () => {
    const result = await getPageSlugAvailability(
      { slug: "about" },
      async (candidates) => candidates,
    );
    expect(result.suggestion).toBeNull();
    expect(result.available).toBe(false);
  });
  it("forwards edit exclusion to lookup", async () => {
    const id = randomUUID();
    const lookup = vi.fn(async () => [] as string[]);
    await getPageSlugAvailability({ slug: "about", excludePageId: id }, lookup);
    expect(lookup).toHaveBeenCalledWith(pageSlugCandidates("about"), id);
  });
  it("does not report availability when lookup fails", async () => {
    await expect(
      getPageSlugAvailability({ slug: "about" }, async () => {
        throw new Error("offline");
      }),
    ).rejects.toThrow("offline");
  });
});
