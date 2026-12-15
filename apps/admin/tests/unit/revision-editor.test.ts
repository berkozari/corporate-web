import { describe, expect, it } from "vitest";
import { createDefaultPageBlock, type RevisionSnapshot } from "@corporate-web/contracts";
import {
  prepareRevisionSnapshot,
  revisionMedia,
  scheduleUtc,
} from "@/features/pages/utils/revision-editor";
const pageId = "550e8400-e29b-41d4-a716-446655440000";
const blockId = "550e8400-e29b-41d4-a716-446655440001";
const mediaId = "550e8400-e29b-41d4-a716-446655440002";
const snapshot: RevisionSnapshot = {
  page: { title: "About", slug: "about", body: "", seoTitle: null, seoDescription: null },
  translations: [],
  blocks: [],
  mediaReferences: [],
};
const media = { coverMediaId: mediaId, ogMediaId: null };
describe("Revision editor", () => {
  it("reconstructs page media references", () => {
    const prepared = prepareRevisionSnapshot(pageId, snapshot, "[]", media);
    expect(prepared.mediaReferences).toEqual([
      { ownerKey: `page:${pageId}:cover`, mediaAssetId: mediaId },
    ]);
    expect(revisionMedia(pageId, prepared)).toEqual(media);
    expect(snapshot.mediaReferences).toEqual([]);
  });
  it("normalizes positions and derives translated block media pins", () => {
    const block = {
      ...createDefaultPageBlock("IMAGE"),
      sourceBlockId: blockId,
      position: 9,
      isEnabled: true,
      data: { mediaId, altText: "Image", caption: "" },
      translations: [
        { locale: "tr", schemaVersion: 1, data: { mediaId, altText: "Görsel", caption: "" } },
      ],
    };
    const prepared = prepareRevisionSnapshot(pageId, snapshot, JSON.stringify([block]), {
      coverMediaId: null,
      ogMediaId: null,
    });
    expect(prepared.blocks[0]?.position).toBe(0);
    expect(prepared.mediaReferences).toEqual([
      { ownerKey: `page:${pageId}:block:${blockId}`, mediaAssetId: mediaId },
      { ownerKey: `page:${pageId}:block:${blockId}:locale:tr`, mediaAssetId: mediaId },
    ]);
  });
  it("rejects duplicate block identity", () => {
    const block = {
      ...createDefaultPageBlock("SPACER"),
      sourceBlockId: blockId,
      position: 0,
      isEnabled: true,
      translations: [],
    };
    expect(() =>
      prepareRevisionSnapshot(pageId, snapshot, JSON.stringify([block, block]), media),
    ).toThrow();
  });
  it("rejects malformed block JSON", () =>
    expect(() => prepareRevisionSnapshot(pageId, snapshot, "[", media)).toThrow());
  it("normalizes explicit timezone", () =>
    expect(scheduleUtc("2026-12-16T14:00:00+03:00", Date.parse("2026-12-15T00:00:00Z"))).toBe(
      "2026-12-16T11:00:00.000Z",
    ));
  it("rejects missing timezone and past dates", () => {
    expect(() => scheduleUtc("2026-12-16T14:00:00", 0)).toThrow();
    expect(() => scheduleUtc("2026-12-16T14:00:00Z", Date.parse("2026-12-17T00:00:00Z"))).toThrow();
  });
});
