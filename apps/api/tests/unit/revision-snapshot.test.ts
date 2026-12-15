import { describe, expect, it } from "vitest";
import { type RevisionSnapshot } from "@corporate-web/contracts";
import {
  normalizeRevisionSnapshot,
  assertRevisionReady,
  legacySnapshotHash,
} from "../../src/modules/publishing/revision-snapshot.js";
const pageId = "550e8400-e29b-41d4-a716-446655440000";
const blockId = "550e8400-e29b-41d4-a716-446655440001";
const mediaId = "550e8400-e29b-41d4-a716-446655440002";
function firstBlock(snapshot: RevisionSnapshot) {
  const block = snapshot.blocks[0];
  if (!block) throw new Error("Missing test block");
  return block;
}
function fixture(): RevisionSnapshot {
  const page = { title: "About", slug: "about", body: "", seoTitle: null, seoDescription: null };
  return {
    page,
    translations: [{ ...page, locale: "tr", title: "Hakkımızda", slug: "hakkimizda" }],
    blocks: [
      {
        sourceBlockId: blockId,
        type: "SPACER",
        position: 0,
        schemaVersion: 1,
        isEnabled: true,
        data: { size: "MD" },
        translations: [{ locale: "tr", schemaVersion: 1, data: { size: "MD" } }],
      },
    ],
    mediaReferences: [],
  };
}
describe("revision snapshot policy", () => {
  it("accepts a complete multilingual snapshot", () => {
    expect(() => assertRevisionReady(normalizeRevisionSnapshot(pageId, fixture()))).not.toThrow();
  });
  it("allows missing Turkish page in draft but not review", () => {
    const snapshot = fixture();
    snapshot.translations = [];
    expect(() => assertRevisionReady(normalizeRevisionSnapshot(pageId, snapshot))).toThrow();
  });
  it("requires enabled block translations", () => {
    const snapshot = fixture();
    firstBlock(snapshot).translations = [];
    expect(() => assertRevisionReady(normalizeRevisionSnapshot(pageId, snapshot))).toThrow();
  });
  it("allows disabled blocks without translations", () => {
    const snapshot = fixture();
    firstBlock(snapshot).translations = [];
    firstBlock(snapshot).isEnabled = false;
    expect(() => assertRevisionReady(normalizeRevisionSnapshot(pageId, snapshot))).not.toThrow();
  });
  it("rejects invalid registry content", () => {
    const snapshot = fixture();
    firstBlock(snapshot).data = { size: "INVALID" };
    expect(() => normalizeRevisionSnapshot(pageId, snapshot)).toThrow();
  });
  it("rejects duplicate block identities", () => {
    const snapshot = fixture();
    snapshot.blocks.push({ ...firstBlock(snapshot), position: 1 });
    expect(() => normalizeRevisionSnapshot(pageId, snapshot)).toThrow();
  });
  it("rejects noncontiguous positions", () => {
    const snapshot = fixture();
    firstBlock(snapshot).position = 1;
    expect(() => normalizeRevisionSnapshot(pageId, snapshot)).toThrow();
  });
  it("rejects foreign owner keys", () => {
    const snapshot = fixture();
    snapshot.mediaReferences.push({ ownerKey: `page:${blockId}:cover`, mediaAssetId: mediaId });
    expect(() => normalizeRevisionSnapshot(pageId, snapshot)).toThrow();
  });
  it("rejects duplicate cover references", () => {
    const snapshot = fixture();
    snapshot.mediaReferences = Array.from({ length: 2 }, () => ({
      ownerKey: `page:${pageId}:cover`,
      mediaAssetId: mediaId,
    }));
    expect(() => normalizeRevisionSnapshot(pageId, snapshot)).toThrow();
  });
  it("requires exact block media references", () => {
    const snapshot = fixture();
    snapshot.blocks[0] = {
      ...firstBlock(snapshot),
      type: "IMAGE",
      data: { mediaId, altText: "", caption: "" },
      translations: [],
    };
    expect(() => normalizeRevisionSnapshot(pageId, snapshot)).toThrow();
    snapshot.mediaReferences = [
      { ownerKey: `page:${pageId}:block:${blockId}`, mediaAssetId: mediaId },
    ];
    expect(() => normalizeRevisionSnapshot(pageId, snapshot)).not.toThrow();
  });
  it("rejects reserved slug", () => {
    const snapshot = fixture();
    snapshot.page.slug = "admin";
    expect(() => normalizeRevisionSnapshot(pageId, snapshot)).toThrow();
  });
  it("hashes semantically identical key orders identically", () => {
    const a = fixture();
    const b = {
      ...a,
      page: {
        seoDescription: a.page.seoDescription,
        seoTitle: a.page.seoTitle,
        body: a.page.body,
        slug: a.page.slug,
        title: a.page.title,
      },
    };
    expect(legacySnapshotHash(a, "DRAFT", null)).toEqual(legacySnapshotHash(b, "DRAFT", null));
    expect(legacySnapshotHash(a, "PUBLISHED", new Date())).not.toEqual(
      legacySnapshotHash(b, "DRAFT", null),
    );
  });
});
