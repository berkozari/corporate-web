import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { PageService } from "../../src/modules/pages/page.service.js";
import {
  PageSlugConflictError,
  type PageRepository,
  type PageRecord,
} from "../../src/modules/pages/page-repository.js";

function setup() {
  const actor = randomUUID();
  const record: PageRecord = {
    id: randomUUID(),
    title: "About",
    slug: "about",
    body: "",
    status: "DRAFT",
    seoTitle: null,
    seoDescription: null,
    createdById: actor,
    updatedById: actor,
    publishedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const repository = {
    create: vi.fn<PageRepository["create"]>().mockResolvedValue(record),
    findById: vi.fn<PageRepository["findById"]>().mockResolvedValue(record),
    findBySlug: vi.fn<PageRepository["findBySlug"]>().mockResolvedValue(record),
    findPage: vi.fn<PageRepository["findPage"]>().mockResolvedValue({ items: [], total: 0 }),
    updateDraft: vi
      .fn<PageRepository["updateDraft"]>()
      .mockResolvedValue({ kind: "updated", value: record }),
    deleteDraft: vi
      .fn<PageRepository["deleteDraft"]>()
      .mockResolvedValue({ kind: "updated", value: null }),
  } satisfies PageRepository;
  return { service: new PageService(repository), repository, actor, record };
}
describe("PageService", () => {
  it("normalizes title and supplies default body", async () => {
    const { service, repository, actor, record } = setup();
    await expect(service.create({ title: " About ", slug: "about" }, actor)).resolves.toEqual(
      record,
    );
    expect(repository.create).toHaveBeenCalledWith(
      { title: "About", slug: "about", body: "" },
      actor,
    );
  });
  it.each([
    { title: " ", slug: "about" },
    { title: "About", slug: "About" },
    { title: "About", slug: "about", status: "PUBLISHED" },
    { title: "About", slug: "about", createdById: randomUUID() },
    { title: "About", slug: "about", body: "x".repeat(100001) },
    { title: "About", slug: "about", body: String.fromCharCode(0) },
  ])("rejects invalid or unauthorized fields %#", async (input) => {
    const { service, repository, actor } = setup();
    await expect(service.create(input, actor)).rejects.toMatchObject({ statusCode: 400 });
    expect(repository.create).not.toHaveBeenCalled();
  });
  it("rejects invalid actor identity", async () => {
    const { service, repository } = setup();
    await expect(
      service.create({ title: "About", slug: "about" }, "invalid"),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(repository.create).not.toHaveBeenCalled();
  });
  it("maps duplicate slug to conflict", async () => {
    const { service, repository, actor } = setup();
    repository.create.mockRejectedValue(new PageSlugConflictError());
    await expect(service.create({ title: "About", slug: "about" }, actor)).rejects.toMatchObject({
      statusCode: 409,
      code: "PAGE_SLUG_CONFLICT",
    });
  });
  it("finds a page by id and slug", async () => {
    const { service, repository, record } = setup();
    await expect(service.getById(record.id)).resolves.toEqual(record);
    await expect(service.getBySlug(record.slug)).resolves.toEqual(record);
    expect(repository.findById).toHaveBeenCalledWith(record.id);
    expect(repository.findBySlug).toHaveBeenCalledWith(record.slug);
  });
  it("returns not found for a missing page", async () => {
    const { service, repository, record } = setup();
    repository.findById.mockResolvedValue(null);
    await expect(service.getById(record.id)).rejects.toMatchObject({ statusCode: 404 });
  });
  it("rejects malformed UUIDs", async () => {
    const { service, repository } = setup();
    await expect(service.getById("bad-id")).rejects.toMatchObject({ statusCode: 400 });
    expect(repository.findById).not.toHaveBeenCalled();
  });
  it("uses default pagination and validates query options", async () => {
    const { service, repository } = setup();
    await service.list({});
    expect(repository.findPage).toHaveBeenCalledWith({
      page: 1,
      limit: 20,
      sortBy: "updatedAt",
      sortOrder: "desc",
    });
    await service.list({
      page: "2",
      limit: "10",
      status: "DRAFT",
      search: " about ",
      sortBy: "title",
      sortOrder: "asc",
    });
    expect(repository.findPage).toHaveBeenLastCalledWith({
      page: 2,
      limit: 10,
      status: "DRAFT",
      search: "about",
      sortBy: "title",
      sortOrder: "asc",
    });
    await expect(service.list({ limit: 101 })).rejects.toMatchObject({ statusCode: 400 });
  });
  it("updates only supplied fields", async () => {
    const { service, repository, actor, record } = setup();
    await service.update(record.id, { body: "  Text\n" }, actor);
    expect(repository.updateDraft).toHaveBeenCalledWith(record.id, { body: "  Text\n" }, actor);
  });
  it("rejects empty or privileged updates", async () => {
    const { service, repository, actor, record } = setup();
    await expect(service.update(record.id, {}, actor)).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.update(record.id, { publishedAt: null }, actor)).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(repository.updateDraft).not.toHaveBeenCalled();
  });
  it("maps state and missing conflicts for updates", async () => {
    const { service, repository, actor, record } = setup();
    repository.updateDraft
      .mockResolvedValueOnce({ kind: "conflict" })
      .mockResolvedValueOnce({ kind: "missing" });
    await expect(service.update(record.id, { title: "New" }, actor)).rejects.toMatchObject({
      statusCode: 409,
    });
    await expect(service.update(record.id, { title: "New" }, actor)).rejects.toMatchObject({
      statusCode: 404,
    });
  });
  it("maps update slug conflict", async () => {
    const { service, repository, actor, record } = setup();
    repository.updateDraft.mockRejectedValue(new PageSlugConflictError());
    await expect(service.update(record.id, { slug: "other" }, actor)).rejects.toMatchObject({
      statusCode: 409,
      code: "PAGE_SLUG_CONFLICT",
    });
  });
  it("deletes drafts and maps conflicts", async () => {
    const { service, repository, record } = setup();
    await expect(service.delete(record.id)).resolves.toBeUndefined();
    repository.deleteDraft
      .mockResolvedValueOnce({ kind: "conflict" })
      .mockResolvedValueOnce({ kind: "missing" });
    await expect(service.delete(record.id)).rejects.toMatchObject({ statusCode: 409 });
    await expect(service.delete(record.id)).rejects.toMatchObject({ statusCode: 404 });
  });
  it("does not mask unexpected database failures", async () => {
    const { service, repository, actor } = setup();
    const error = new Error("Unexpected database error");
    repository.create.mockRejectedValue(error);
    await expect(service.create({ title: "About", slug: "about" }, actor)).rejects.toBe(error);
  });
});
