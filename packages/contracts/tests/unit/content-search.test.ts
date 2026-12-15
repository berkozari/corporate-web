import { describe, expect, it } from "vitest";
import { contentSearchInputSchema } from "../../src/content-search.js";

describe("content search foundation", () => {
  it("normalizes English input", () => {
    expect(
      contentSearchInputSchema.parse({ locale: "en", query: "  software architecture  " }),
    ).toEqual({ locale: "en", query: "software architecture" });
  });
  it("accepts Turkish letters", () => {
    expect(
      contentSearchInputSchema.safeParse({ locale: "tr", query: "yazılım geliştirme" }).success,
    ).toBe(true);
  });
  it("requires an explicit supported locale", () => {
    for (const locale of [undefined, "de", "TR", "en-US"])
      expect(contentSearchInputSchema.safeParse({ locale, query: "software" }).success).toBe(false);
  });
  it("rejects short or oversized queries", () => {
    for (const query of ["", "  ", "a", "x".repeat(161)])
      expect(contentSearchInputSchema.safeParse({ locale: "en", query }).success).toBe(false);
  });
  it("rejects control characters and invalid Unicode", () => {
    for (const query of ["a\u0000b", "a\nb", "\nsoftware", "a\u007fb", "a\ud800b"])
      expect(contentSearchInputSchema.safeParse({ locale: "en", query }).success).toBe(false);
  });
  it("treats syntax-like input as plain text, not executable syntax", () => {
    expect(
      contentSearchInputSchema.safeParse({ locale: "en", query: "foo | !bar:*, ' OR 1=1" }).success,
    ).toBe(true);
  });
  it("rejects unknown input fields and non-string queries", () => {
    expect(
      contentSearchInputSchema.safeParse({ locale: "en", query: "software", sql: "anything" })
        .success,
    ).toBe(false);
    expect(contentSearchInputSchema.safeParse({ locale: "en", query: ["software"] }).success).toBe(
      false,
    );
  });
});
