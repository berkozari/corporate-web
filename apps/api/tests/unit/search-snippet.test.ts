import { describe, expect, it } from "vitest";
import { collectSearchText, searchSnippet } from "../../src/modules/search/search-snippet.js";
describe("search snippets", () => {
  it("reads only visible text, excluding raw attribute values", () => {
    expect(
      collectSearchText({
        type: "doc",
        content: [
          {
            type: "text",
            text: "Hello",
            marks: [{ type: "link", attrs: { href: "https://secret.example" } }],
          },
        ],
        mediaId: "secret",
      }),
    ).toEqual(["Hello"]);
    expect(
      collectSearchText([
        { type: "CTA", data: { title: "Title", button: { label: "Go", href: "/private" } } },
      ]),
    ).toEqual(["Title", "Go"]);
  });
  it("prefers text containing the term, normalizes spaces and falls back safely", () => {
    expect(searchSnippet(["Summary", "An   architecture example"], "architecture", "en")).toBe(
      "An architecture example",
    );
    expect(searchSnippet(["Fallback"], "unmatched", "en")).toBe("Fallback");
    expect(searchSnippet([], "test", "en")).toBe("");
  });
  it("uses Turkish case mapping", () =>
    expect(searchSnippet(["Other", "İSTANBUL"], "istanbul", "tr")).toBe("İSTANBUL"));
  it("bounds Unicode text without splitting surrogate pairs", () => {
    const result = searchSnippet(
      ["😀".repeat(300) + " architecture " + "😀".repeat(300)],
      "architecture",
      "en",
    );
    expect(Array.from(result).length).toBeLessThanOrEqual(242);
    expect(result).toContain("architecture");
    expect(result).not.toMatch(/[\uD800-\uDFFF]/u);
  });
});
