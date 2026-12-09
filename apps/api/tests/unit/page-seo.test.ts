import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { updatePageSeoSchema } from "@corporate-web/contracts";
import {
  PageSeoService,
  resolvePageSeo,
  type PageSeoRepository,
} from "../../src/modules/pages/page-seo.service.js";
import type { PageRecord } from "../../src/modules/pages/page-repository.js";

const id = randomUUID();
const actor = randomUUID();
const time = new Date("2026-01-01T00:00:00Z");
const row: PageRecord = {
  id,
  title: "About",
  slug: "about",
  body: "Plain text",
  status: "DRAFT",
  seoTitle: null,
  seoDescription: null,
  createdById: id,
  updatedById: actor,
  publishedAt: null,
  createdAt: time,
  updatedAt: time,
};
function fixture() {
  const repository = { updateDraftSeo: vi.fn<PageSeoRepository["updateDraftSeo"]>() };
  return { repository, service: new PageSeoService(repository) };
}
describe("SEO contracts", () => {
  it("trims title and description", () =>
    expect(
      updatePageSeoSchema.parse({ seoTitle: "  Title  ", seoDescription: " Description " }),
    ).toEqual({ seoTitle: "Title", seoDescription: "Description" }));
  it("accepts partial updates and null clearing", () =>
    expect(updatePageSeoSchema.parse({ seoTitle: null })).toEqual({ seoTitle: null }));
  it.each([
    {},
    { title: "Other" },
    { status: "PUBLISHED" },
    { updatedById: actor },
    { seoTitle: " " },
    { seoDescription: "" },
    { seoTitle: "a".repeat(256) },
    { seoDescription: "a".repeat(501) },
    { seoTitle: "a" + String.fromCharCode(0) + "b" },
    { seoDescription: "a\nb" },
    { seoTitle: 42 },
  ])("rejects invalid patch %#", (input) =>
    expect(updatePageSeoSchema.safeParse(input).success).toBe(false),
  );
  it("accepts exact length limits", () =>
    expect(
      updatePageSeoSchema.safeParse({ seoTitle: "a".repeat(255), seoDescription: "b".repeat(500) })
        .success,
    ).toBe(true));
});
describe("Page SEO service", () => {
  it("forwards only normalized fields and authenticated actor", async () => {
    const { repository, service } = fixture();
    repository.updateDraftSeo.mockResolvedValue({ kind: "updated", value: row });
    expect(await service.update(id, { seoTitle: " Title " }, actor)).toEqual(row);
    expect(repository.updateDraftSeo).toHaveBeenCalledWith(id, { seoTitle: "Title" }, actor);
  });
  it("rejects invalid input or identity before writes", async () => {
    const { repository, service } = fixture();
    await expect(service.update(id, {}, actor)).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.update("bad", { seoTitle: null }, actor)).rejects.toMatchObject({
      statusCode: 400,
    });
    await expect(service.update(id, { seoTitle: null }, "bad")).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(repository.updateDraftSeo).not.toHaveBeenCalled();
  });
  it.each([
    { kind: "missing", status: 404 },
    { kind: "conflict", status: 409 },
  ] as const)("maps $kind", async ({ kind, status }) => {
    const { repository, service } = fixture();
    repository.updateDraftSeo.mockResolvedValue({ kind });
    await expect(service.update(id, { seoTitle: null }, actor)).rejects.toMatchObject({
      statusCode: status,
    });
  });
  it("propagates infrastructure errors", async () => {
    const { repository, service } = fixture();
    const error = new Error("Database unavailable");
    repository.updateDraftSeo.mockRejectedValue(error);
    await expect(service.update(id, { seoTitle: null }, actor)).rejects.toBe(error);
  });
});
describe("Effective SEO metadata", () => {
  it("prefers explicit metadata", () =>
    expect(resolvePageSeo({ ...row, seoTitle: "Custom", seoDescription: "Description" })).toEqual({
      title: "Custom",
      description: "Description",
    }));
  it("uses title and normalized body", () =>
    expect(resolvePageSeo({ ...row, body: " Some\n  text " })).toEqual({
      title: "About",
      description: "Some text",
    }));
  it("returns null for empty body", () =>
    expect(resolvePageSeo({ ...row, body: " \n " }).description).toBeNull());
  it("falls back for legacy blank overrides", () =>
    expect(resolvePageSeo({ ...row, seoTitle: " ", seoDescription: " " })).toEqual({
      title: "About",
      description: "Plain text",
    }));
  it("bounds the excerpt without splitting surrogate pairs", () =>
    expect(resolvePageSeo({ ...row, body: "a".repeat(159) + "😀" }).description).toBe(
      "a".repeat(159),
    ));
  it("preserves the explicit description instead of truncating it", () =>
    expect(resolvePageSeo({ ...row, seoDescription: "a".repeat(500) }).description).toBe(
      "a".repeat(500),
    ));
});
