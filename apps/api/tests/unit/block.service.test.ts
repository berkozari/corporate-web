import { describe, expect, it, vi } from "vitest";
import { createDefaultPageBlock } from "@corporate-web/contracts";
import type {
  BlockRecord,
  BlockRepository,
} from "../../src/modules/page-builder/block-repository.js";
import { BlockService } from "../../src/modules/page-builder/block.service.js";

const pageId = "550e8400-e29b-41d4-a716-446655440000";
const blockId = "550e8400-e29b-41d4-a716-446655440001";
const actorId = "550e8400-e29b-41d4-a716-446655440002";
const content = createDefaultPageBlock("SPACER");
const record: BlockRecord = {
  ...content,
  id: blockId,
  pageId,
  position: 0,
  isEnabled: true,
  createdAt: new Date(0),
  updatedAt: new Date(0),
};
function setup() {
  const repository = {
    findAll: vi.fn<BlockRepository["findAll"]>().mockResolvedValue([record]),
    findById: vi.fn<BlockRepository["findById"]>().mockResolvedValue(record),
    append: vi.fn<BlockRepository["append"]>().mockResolvedValue({ kind: "ok", value: record }),
    updateDraft: vi
      .fn<BlockRepository["updateDraft"]>()
      .mockResolvedValue({ kind: "ok", value: record }),
    reorderDraft: vi
      .fn<BlockRepository["reorderDraft"]>()
      .mockResolvedValue({ kind: "ok", value: [record] }),
    deleteDraft: vi
      .fn<BlockRepository["deleteDraft"]>()
      .mockResolvedValue({ kind: "ok", value: null }),
  };
  return { repository, service: new BlockService(repository) };
}
describe("BlockService", () => {
  it("lists validated content", async () => {
    const { service, repository } = setup();
    expect(await service.list(pageId)).toEqual([record]);
    expect(repository.findAll).toHaveBeenCalledWith(pageId);
  });
  it("normalizes and scopes detail IDs", async () => {
    const { service, repository } = setup();
    expect(await service.getById(pageId.toUpperCase(), blockId)).toEqual(record);
    expect(repository.findById).toHaveBeenCalledWith(pageId, blockId);
  });
  it("rejects invalid stored content", async () => {
    const { service, repository } = setup();
    repository.findAll.mockResolvedValue([{ ...record, data: {} }]);
    await expect(service.list(pageId)).rejects.toThrow("Invalid persisted page block content");
  });
  it("distinguishes missing and empty pages", async () => {
    const { service, repository } = setup();
    repository.findAll.mockResolvedValueOnce(null).mockResolvedValueOnce([]);
    await expect(service.list(pageId)).rejects.toMatchObject({ statusCode: 404 });
    expect(await service.list(pageId)).toEqual([]);
  });
  it("rejects absent block", async () => {
    const { service, repository } = setup();
    repository.findById.mockResolvedValue(null);
    await expect(service.getById(pageId, blockId)).rejects.toMatchObject({ statusCode: 404 });
  });
  it("appends validated content with trusted actor", async () => {
    const { service, repository } = setup();
    await service.create(pageId, content, actorId);
    expect(repository.append).toHaveBeenCalledWith(pageId, content, actorId);
  });
  it.each([
    { ...content, position: 9 },
    { ...content, schemaVersion: 2 },
    { ...content, data: { size: "BAD" } },
  ])("rejects invalid create input", async (input) => {
    const { service, repository } = setup();
    await expect(service.create(pageId, input, actorId)).rejects.toMatchObject({ statusCode: 400 });
    expect(repository.append).not.toHaveBeenCalled();
  });
  it("rejects malformed actor ID", async () => {
    const { service, repository } = setup();
    await expect(service.create(pageId, content, "bad")).rejects.toMatchObject({ statusCode: 400 });
    expect(repository.append).not.toHaveBeenCalled();
  });
  it("accepts false visibility", async () => {
    const { service, repository } = setup();
    await service.update(pageId, blockId, { isEnabled: false }, actorId);
    expect(repository.updateDraft).toHaveBeenCalledWith(
      pageId,
      blockId,
      { isEnabled: false },
      actorId,
    );
  });
  it.each([{}, { position: 2 }, { isEnabled: "false" }, { content, pageId }])(
    "rejects invalid patch",
    async (input) => {
      const { service, repository } = setup();
      await expect(service.update(pageId, blockId, input, actorId)).rejects.toMatchObject({
        statusCode: 400,
      });
      expect(repository.updateDraft).not.toHaveBeenCalled();
    },
  );
  it.each([
    { kind: "missing-page", code: "NOT_FOUND" },
    { kind: "missing-block", code: "NOT_FOUND" },
    { kind: "state-conflict", code: "PAGE_STATE_CONFLICT" },
    { kind: "limit", code: "PAGE_BLOCK_LIMIT" },
    { kind: "type-conflict", code: "BLOCK_TYPE_CONFLICT" },
  ] as const)("maps $kind", async ({ kind, code }) => {
    const { service, repository } = setup();
    repository.updateDraft.mockResolvedValue({ kind });
    await expect(service.update(pageId, blockId, { content }, actorId)).rejects.toMatchObject({
      code,
    });
  });
  it("deletes scoped block and returns void", async () => {
    const { service, repository } = setup();
    expect(await service.delete(pageId, blockId, actorId)).toBeUndefined();
    expect(repository.deleteDraft).toHaveBeenCalledWith(pageId, blockId, actorId);
  });
  it("preserves unexpected errors", async () => {
    const { service, repository } = setup();
    const error = new Error("DB unavailable");
    repository.append.mockRejectedValue(error);
    await expect(service.create(pageId, content, actorId)).rejects.toBe(error);
  });
});

describe("BlockService reorder", () => {
  it("validates and forwards full order", async () => {
    const { service, repository } = setup();
    const input = { expectedBlockIds: [blockId], blockIds: [blockId] };
    expect(await service.reorder(pageId, input, actorId)).toEqual([record]);
    expect(repository.reorderDraft).toHaveBeenCalledWith(pageId, input, actorId);
  });
  it("rejects invalid permutation before repository call", async () => {
    const { service, repository } = setup();
    await expect(
      service.reorder(pageId, { expectedBlockIds: [blockId], blockIds: [] }, actorId),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(repository.reorderDraft).not.toHaveBeenCalled();
  });
  it("maps stale order to conflict", async () => {
    const { service, repository } = setup();
    repository.reorderDraft.mockResolvedValue({ kind: "order-conflict" });
    await expect(
      service.reorder(pageId, { expectedBlockIds: [blockId], blockIds: [blockId] }, actorId),
    ).rejects.toMatchObject({ code: "BLOCK_ORDER_CONFLICT" });
  });
});
