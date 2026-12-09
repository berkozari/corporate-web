import { describe, expect, it } from "vitest";
import {
  canTransitionPage,
  isPagePublicationConsistent,
  isPageSlug,
} from "../../src/modules/pages/page-domain.js";

describe("page slug", () => {
  it.each(["home", "about-us", "2026", "a".repeat(150)])("accepts canonical slug %s", (slug) => {
    expect(isPageSlug(slug)).toBe(true);
  });
  it.each(["", "About", "a--b", "-a", "a-", "a/b", "a_b", "a b", "a\n", "şirket", "a".repeat(151)])(
    "rejects invalid slug %j",
    (slug) => {
      expect(isPageSlug(slug)).toBe(false);
    },
  );
});

describe("page lifecycle", () => {
  it("permits publish and unpublish only", () => {
    expect(canTransitionPage("DRAFT", "PUBLISHED")).toBe(true);
    expect(canTransitionPage("PUBLISHED", "DRAFT")).toBe(true);
    expect(canTransitionPage("DRAFT", "DRAFT")).toBe(false);
    expect(canTransitionPage("PUBLISHED", "PUBLISHED")).toBe(false);
  });
  it("requires consistent publication timestamps", () => {
    const date = new Date("2026-01-01T00:00:00Z");
    expect(isPagePublicationConsistent("DRAFT", null)).toBe(true);
    expect(isPagePublicationConsistent("PUBLISHED", date)).toBe(true);
    expect(isPagePublicationConsistent("DRAFT", date)).toBe(false);
    expect(isPagePublicationConsistent("PUBLISHED", null)).toBe(false);
    expect(isPagePublicationConsistent("PUBLISHED", new Date(NaN))).toBe(false);
  });
});
