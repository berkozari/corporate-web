import { describe, expect, it } from "vitest";
import type { CorporateEditorialKind, RevisionSnapshot } from "@corporate-web/contracts";
import {
  appendCorporateBlocks,
  type CorporateSource,
} from "../../src/modules/corporate-content/corporate-publication.blocks.js";
const id = "550e8400-e29b-41d4-a716-446655440000";
const empty: RevisionSnapshot = {
  page: { title: "Page", slug: "page", body: "", seoTitle: null, seoDescription: null },
  translations: [],
  blocks: [],
  mediaReferences: [],
};
const row: CorporateSource = {
  id,
  position: 0,
  isVisible: true,
  isFeatured: false,
  title: "EN title",
  summary: "EN summary",
  name: "Name",
  role: "Role",
  question: "Question",
  answer: "Answer",
  authorName: "Author",
  quote: "Quote",
  problem: "Problem",
  solution: "Solution",
  outcome: "Outcome",
  translations: [
    {
      title: "TR title",
      summary: "TR summary",
      name: "TR name",
      role: "TR role",
      question: "TR question",
      answer: "TR answer",
      quote: "TR quote",
      problem: "TR problem",
      solution: "TR solution",
      outcome: "TR outcome",
    },
  ],
};
const kinds: CorporateEditorialKind[] = [
  "services",
  "projects",
  "case-studies",
  "team-members",
  "faqs",
  "testimonials",
  "clients",
];
describe("corporate block snapshots", () => {
  it.each(kinds)("maps %s into independent bilingual blocks", (kind) => {
    const result = appendCorporateBlocks(id, empty, kind, [{ row, mediaId: null }]);
    expect(result.blocks).toHaveLength(1);
    expect(result.blocks[0]?.translations[0]?.locale).toBe("tr");
    expect(result.blocks[0]?.isEnabled).toBe(true);
    expect(empty.blocks).toHaveLength(0);
  });
  it("creates localized image blocks and both reference owner keys", () => {
    const result = appendCorporateBlocks(id, empty, "services", [{ row, mediaId: id }]);
    expect(result.blocks.map((block) => block.type)).toEqual(["RICH_TEXT", "IMAGE"]);
    const image = result.blocks[1];
    expect(result.mediaReferences).toEqual([
      { ownerKey: `page:${id}:block:${image?.sourceBlockId}`, mediaAssetId: id },
      { ownerKey: `page:${id}:block:${image?.sourceBlockId}:locale:tr`, mediaAssetId: id },
    ]);
    expect(image?.translations[0]?.data.altText).toBe("TR title");
  });
  it("rejects hidden or untranslated records", () => {
    for (const invalid of [
      { ...row, isVisible: false },
      { ...row, translations: [] },
    ])
      expect(() =>
        appendCorporateBlocks(id, empty, "services", [{ row: invalid, mediaId: null }]),
      ).toThrow();
  });
  it("rejects overlong text without truncating", () =>
    expect(() =>
      appendCorporateBlocks(id, empty, "services", [
        { row: { ...row, body: "a".repeat(20_001) }, mediaId: null },
      ]),
    ).toThrow());
  it("keeps shared name but never falls back to EN role", () => {
    const result = appendCorporateBlocks(id, empty, "team-members", [{ row, mediaId: null }]);
    expect(JSON.stringify(result.blocks[0]?.translations)).toContain("Name");
    expect(JSON.stringify(result.blocks[0]?.translations)).toContain("TR role");
    expect(() =>
      appendCorporateBlocks(id, empty, "team-members", [
        { row: { ...row, translations: [{}] }, mediaId: null },
      ]),
    ).toThrow();
  });
});
