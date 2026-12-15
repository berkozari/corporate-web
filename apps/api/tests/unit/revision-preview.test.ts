import { describe, expect, it } from "vitest";
import type { RevisionSnapshot } from "@corporate-web/contracts";
import {
  digestPreviewToken,
  selectPreviewContent,
} from "../../src/modules/publishing/revision-preview.service.js";
const page = {
  title: "English",
  slug: "english",
  body: "English body",
  seoTitle: null,
  seoDescription: null,
};
const snapshot: RevisionSnapshot = {
  page,
  translations: [{ ...page, title: "Türkçe", slug: "turkce", body: "Türkçe body", locale: "tr" }],
  blocks: [
    {
      sourceBlockId: "550e8400-e29b-41d4-a716-446655440000",
      type: "SPACER",
      position: 0,
      schemaVersion: 1,
      isEnabled: true,
      data: { size: "MD" },
      translations: [],
    },
    {
      sourceBlockId: "550e8400-e29b-41d4-a716-446655440001",
      type: "SPACER",
      position: 1,
      schemaVersion: 1,
      isEnabled: false,
      data: { size: "LG" },
      translations: [],
    },
  ],
  mediaReferences: [],
};
describe("revision preview", () => {
  it("hashes tokens deterministically without storing raw token", () => {
    expect(digestPreviewToken("fixture")).toMatch(/^[a-f0-9]{64}$/);
    expect(digestPreviewToken("fixture")).not.toBe(digestPreviewToken("other"));
  });
  it("selects English and only enabled blocks", () => {
    const result = selectPreviewContent(snapshot, "en");
    expect(result.page.title).toBe("English");
    expect(result.blocks).toHaveLength(1);
    expect(result.blocks[0]?.content?.type).toBe("SPACER");
  });
  it("does not leak English content into Turkish preview", () => {
    const result = selectPreviewContent(snapshot, "tr");
    expect(result.page.title).toBe("Türkçe");
    expect(result.blocks[0]?.content).toBeNull();
    expect(JSON.stringify(result)).not.toContain("English");
  });
  it("rejects missing page locale", () => {
    expect(() => selectPreviewContent({ ...snapshot, translations: [] }, "tr")).toThrow(
      "Preview unavailable",
    );
  });
});
