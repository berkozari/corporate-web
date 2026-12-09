import { describe, expect, it, vi } from "vitest";
import type { PageDetailData } from "@corporate-web/contracts";
import {
  editorValues,
  emptyMedia,
  isEditorDirty,
  planEditorSave,
  saveEditor,
  type SavedPage,
} from "@/features/pages/utils/page-editor";
const id = "550e8400-e29b-41d4-a716-446655440000";
const image = "550e8400-e29b-41d4-a716-446655440001";
const date = "2026-01-01T00:00:00.000Z";
const page: PageDetailData = {
  id,
  title: "About",
  slug: "about",
  body: "Content",
  status: "DRAFT",
  seoTitle: null,
  seoDescription: null,
  createdById: null,
  updatedById: null,
  publishedAt: null,
  createdAt: date,
  updatedAt: date,
};
const saved: SavedPage = { page, media: { ...emptyMedia } };
const values = editorValues(saved);
function operations() {
  return {
    create: vi.fn(async () => ({ data: page })),
    update: vi.fn(async () => ({ data: page })),
    seo: vi.fn(async () => ({ data: { ...page, seoTitle: "SEO" } })),
    media: vi.fn(async () => ({ data: { ...emptyMedia, coverMediaId: image } })),
  };
}
describe("Page editor save planning", () => {
  it("creates only valid core fields and omits empty optional sections", () => {
    expect(planEditorSave(null, { ...values, title: " About " }, emptyMedia)).toEqual({
      create: { title: "About", slug: "about", body: "Content" },
      update: null,
      seo: null,
      media: null,
    });
  });
  it("validates all sections before any write", () => {
    expect(() =>
      planEditorSave(null, { ...values, seoTitle: "a".repeat(256) }, emptyMedia),
    ).toThrow();
    expect(() => planEditorSave(null, values, { ...emptyMedia, coverMediaId: "bad" })).toThrow();
  });
  it("rejects reserved slugs on creation", () =>
    expect(() => planEditorSave(null, { ...values, slug: "admin" }, emptyMedia)).toThrow());
  it("keeps existing slug when editing title", () =>
    expect(planEditorSave(saved, { ...values, title: "Our team" }, emptyMedia).update).toEqual({
      title: "Our team",
    }));
  it("omits unchanged fields including media", () =>
    expect(planEditorSave(saved, values, emptyMedia)).toEqual({
      create: null,
      update: null,
      seo: null,
      media: null,
    }));
  it("clears SEO using null", () =>
    expect(
      planEditorSave({ ...saved, page: { ...page, seoTitle: "Old SEO" } }, values, emptyMedia).seo,
    ).toEqual({ seoTitle: null }));
  it("clears one image without touching the other", () =>
    expect(
      planEditorSave({ ...saved, media: { coverMediaId: image, ogMediaId: image } }, values, {
        coverMediaId: null,
        ogMediaId: image,
      }).media,
    ).toEqual({ coverMediaId: null }));
  it("rejects changes to published pages", () =>
    expect(() =>
      planEditorSave(
        { ...saved, page: { ...page, status: "PUBLISHED", publishedAt: date } },
        values,
        emptyMedia,
      ),
    ).toThrow());
  it("detects dirty form and media values", () => {
    expect(isEditorDirty(saved, values, emptyMedia)).toBe(false);
    expect(isEditorDirty(saved, { ...values, body: "New" }, emptyMedia)).toBe(true);
    expect(isEditorDirty(saved, values, { ...emptyMedia, coverMediaId: image })).toBe(true);
  });
});
describe("Page editor staged persistence", () => {
  it("creates then saves SEO and images using returned ID", async () => {
    const ops = operations();
    const stages = vi.fn();
    const confirmed = vi.fn();
    const result = await saveEditor(
      null,
      planEditorSave(null, { ...values, seoTitle: "SEO" }, { ...emptyMedia, coverMediaId: image }),
      ops,
      () => true,
      stages,
      confirmed,
    );
    expect(stages.mock.calls).toEqual([["create"], ["seo"], ["media"]]);
    expect(confirmed).toHaveBeenCalledTimes(3);
    expect(ops.seo).toHaveBeenCalledWith(id, { seoTitle: "SEO" });
    expect(ops.media).toHaveBeenCalledWith(id, { coverMediaId: image });
    expect(result.media.coverMediaId).toBe(image);
  });
  it("retains created ID and retries only remaining stages", async () => {
    const ops = operations();
    const confirmed: SavedPage[] = [];
    const draft = { ...values, seoTitle: "SEO" };
    const media = { ...emptyMedia, coverMediaId: image };
    ops.seo.mockRejectedValueOnce(new Error("rejected"));
    await expect(
      saveEditor(
        null,
        planEditorSave(null, draft, media),
        ops,
        () => true,
        vi.fn(),
        (next) => confirmed.push(next),
      ),
    ).rejects.toThrow("rejected");
    expect(confirmed).toHaveLength(1);
    expect(ops.media).not.toHaveBeenCalled();
    const previous = confirmed[0]!;
    await saveEditor(
      previous,
      planEditorSave(previous, draft, media),
      ops,
      () => true,
      vi.fn(),
      vi.fn(),
    );
    expect(ops.create).toHaveBeenCalledTimes(1);
    expect(ops.seo).toHaveBeenCalledTimes(2);
    expect(ops.media).toHaveBeenCalledTimes(1);
  });
  it("does not continue after the session changes", async () => {
    const ops = operations();
    let active = true;
    ops.create.mockImplementationOnce(async () => {
      active = false;
      return { data: page };
    });
    const confirmed = vi.fn();
    await expect(
      saveEditor(
        null,
        planEditorSave(null, { ...values, seoTitle: "SEO" }, emptyMedia),
        ops,
        () => active,
        vi.fn(),
        confirmed,
      ),
    ).rejects.toThrow("Session changed");
    expect(confirmed).not.toHaveBeenCalled();
    expect(ops.seo).not.toHaveBeenCalled();
  });
  it("never starts another request after an ambiguous create error", async () => {
    const ops = operations();
    ops.create.mockRejectedValueOnce(new Error("network"));
    await expect(
      saveEditor(
        null,
        planEditorSave(null, { ...values, seoTitle: "SEO" }, emptyMedia),
        ops,
        () => true,
        vi.fn(),
        vi.fn(),
      ),
    ).rejects.toThrow("network");
    expect(ops.create).toHaveBeenCalledTimes(1);
    expect(ops.seo).not.toHaveBeenCalled();
  });
});
