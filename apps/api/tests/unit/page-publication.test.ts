import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { pagePublicationBodySchema, publishedPageSchema } from "@corporate-web/contracts";
import { PagePublicationService } from "../../src/modules/pages/page-publication.service.js";
import type { PagePublicationRepository } from "../../src/modules/pages/page-publication.repository.js";
import type { PageRecord } from "../../src/modules/pages/page-repository.js";

const id = randomUUID();
const actor = randomUUID();
const time = new Date("2026-01-01T00:00:00Z");
const row: PageRecord = {
  id,
  title: "About",
  slug: "about",
  body: "Content",
  seoTitle: null,
  seoDescription: null,
  status: "PUBLISHED",
  publishedAt: time,
  createdById: id,
  updatedById: actor,
  createdAt: time,
  updatedAt: time,
};
function fixture() {
  const repository = {
    publish: vi.fn<PagePublicationRepository["publish"]>(),
    unpublish: vi.fn<PagePublicationRepository["unpublish"]>(),
    findPublishedBySlug: vi.fn<PagePublicationRepository["findPublishedBySlug"]>(),
  };
  return { repository, service: new PagePublicationService(repository) };
}
describe("Publication contracts", () => {
  it("accepts absent or empty body", () => {
    expect(pagePublicationBodySchema.safeParse(undefined).success).toBe(true);
    expect(pagePublicationBodySchema.safeParse({}).success).toBe(true);
  });
  it.each([
    { body: { status: "PUBLISHED" } },
    { body: { publishedAt: time.toISOString() } },
    { body: { updatedById: actor } },
    { body: { title: "Injected" } },
    { body: null },
    { body: [] },
  ])("rejects client-controlled body %#", ({ body }) =>
    expect(pagePublicationBodySchema.safeParse(body).success).toBe(false),
  );
  it("rejects internal actor fields in published projection", () =>
    expect(
      publishedPageSchema.safeParse({
        title: "About",
        slug: "about",
        body: "Content",
        seoTitle: null,
        seoDescription: null,
        publishedAt: time.toISOString(),
        createdById: id,
      }).success,
    ).toBe(false));
});
describe("Page publication service", () => {
  it("delegates publish using verified actor identity", async () => {
    const { repository, service } = fixture();
    repository.publish.mockResolvedValue({ kind: "updated", value: row });
    expect(await service.publish(id, actor)).toEqual(row);
    expect(repository.publish).toHaveBeenCalledWith(id, actor);
  });
  it("delegates unpublish", async () => {
    const { repository, service } = fixture();
    const draft = { ...row, status: "DRAFT" as const, publishedAt: null };
    repository.unpublish.mockResolvedValue({ kind: "updated", value: draft });
    expect(await service.unpublish(id, actor)).toEqual(draft);
    expect(repository.unpublish).toHaveBeenCalledWith(id, actor);
  });
  it.each(["publish", "unpublish"] as const)("maps missing %s", async (method) => {
    const { repository, service } = fixture();
    repository[method].mockResolvedValue({ kind: "missing" });
    await expect(service[method](id, actor)).rejects.toMatchObject({ statusCode: 404 });
  });
  it.each(["publish", "unpublish"] as const)("maps conflicting %s", async (method) => {
    const { repository, service } = fixture();
    repository[method].mockResolvedValue({ kind: "conflict" });
    await expect(service[method](id, actor)).rejects.toMatchObject({ code: "PAGE_STATE_CONFLICT" });
  });
  it("rejects invalid id and actor before writes", async () => {
    const { repository, service } = fixture();
    await expect(service.publish("invalid", actor)).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.unpublish(id, "invalid")).rejects.toMatchObject({ statusCode: 400 });
    expect(repository.publish).not.toHaveBeenCalled();
    expect(repository.unpublish).not.toHaveBeenCalled();
  });
  it("propagates unexpected errors", async () => {
    const { repository, service } = fixture();
    const error = new Error("database unavailable");
    repository.publish.mockRejectedValue(error);
    await expect(service.publish(id, actor)).rejects.toBe(error);
  });
  it("returns a strict public projection", async () => {
    const { repository, service } = fixture();
    repository.findPublishedBySlug.mockResolvedValue(row);
    expect(await service.getPublishedBySlug("about")).toEqual({
      title: row.title,
      slug: row.slug,
      body: row.body,
      seoTitle: null,
      seoDescription: null,
      publishedAt: time.toISOString(),
    });
  });
  it("hides missing or unpublished records", async () => {
    const { repository, service } = fixture();
    repository.findPublishedBySlug.mockResolvedValue(null);
    await expect(service.getPublishedBySlug("about")).rejects.toMatchObject({ statusCode: 404 });
    repository.findPublishedBySlug.mockResolvedValue({ ...row, publishedAt: null });
    await expect(service.getPublishedBySlug("about")).rejects.toMatchObject({ statusCode: 404 });
  });
  it.each(["admin", "Invalid", "a/b"])("hides invalid or reserved slug %s", async (slug) => {
    const { repository, service } = fixture();
    await expect(service.getPublishedBySlug(slug)).rejects.toMatchObject({ statusCode: 404 });
    expect(repository.findPublishedBySlug).not.toHaveBeenCalled();
  });
});
