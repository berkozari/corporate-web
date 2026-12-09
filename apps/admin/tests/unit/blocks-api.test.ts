import { describe, expect, it, vi } from "vitest";
import { createDefaultPageBlock } from "@corporate-web/contracts";
vi.mock("@/services/api/authenticated-api", () => ({ authenticatedRequest: vi.fn() }));
import { authenticatedRequest } from "@/services/api/authenticated-api";
import {
  blockKeys,
  createBlock,
  deleteBlock,
  listBlocks,
  updateBlock,
  reorderBlocks,
} from "@/features/pages/services/blocks.api";
const id = "550e8400-e29b-41d4-a716-446655440000";
const block = "550e8400-e29b-41d4-a716-446655440001";
const base = `/admin/pages/${id}/blocks`;
describe("Block API client", () => {
  it("isolates query keys by session and page", () => {
    expect(blockKeys.list("a", id)).not.toEqual(blockKeys.list("b", id));
    expect(blockKeys.list("a", id)).not.toEqual(blockKeys.list("a", block));
  });
  it("passes the query abort signal", () => {
    const signal = new AbortController().signal;
    void listBlocks(id, signal);
    expect(authenticatedRequest).toHaveBeenLastCalledWith(base, expect.anything(), { signal });
  });
  it("uses the shared default contract for create", () => {
    const content = createDefaultPageBlock("HERO");
    void createBlock(id, content);
    expect(authenticatedRequest).toHaveBeenLastCalledWith(base, expect.anything(), {
      method: "POST",
      data: content,
    });
  });
  it("patches visibility explicitly", () => {
    void updateBlock(id, block, { isEnabled: false });
    expect(authenticatedRequest).toHaveBeenLastCalledWith(`${base}/${block}`, expect.anything(), {
      method: "PATCH",
      data: { isEnabled: false },
    });
  });
  it("uses DELETE with the scoped block ID", () => {
    void deleteBlock(id, block);
    expect(authenticatedRequest).toHaveBeenLastCalledWith(`${base}/${block}`, expect.anything(), {
      method: "DELETE",
    });
  });
  it("rejects invalid IDs and empty patches before requesting", () => {
    vi.mocked(authenticatedRequest).mockClear();
    expect(() => deleteBlock(id, "../media")).toThrow();
    expect(() => updateBlock(id, block, {})).toThrow();
    expect(authenticatedRequest).not.toHaveBeenCalled();
  });
});

describe("Block reorder API", () => {
  it("sends both snapshots in one PUT", () => {
    const order = { expectedBlockIds: [id, block], blockIds: [block, id] };
    void reorderBlocks(id, order);
    expect(authenticatedRequest).toHaveBeenLastCalledWith(`${base}/order`, expect.anything(), {
      method: "PUT",
      data: order,
    });
  });
  it("rejects invalid permutations before requesting", () => {
    vi.mocked(authenticatedRequest).mockClear();
    expect(() =>
      reorderBlocks(id, { expectedBlockIds: [id, block], blockIds: [id, id] }),
    ).toThrow();
    expect(authenticatedRequest).not.toHaveBeenCalled();
  });
});

describe("Block content API", () => {
  it("sends only the explicit content patch", () => {
    const content = { type: "SPACER", schemaVersion: 1, data: { size: "XL" } } as const;
    void updateBlock(id, block, { content });
    expect(authenticatedRequest).toHaveBeenLastCalledWith(`${base}/${block}`, expect.anything(), {
      method: "PATCH",
      data: { content },
    });
  });
  it("rejects unsafe content before the request", () => {
    vi.mocked(authenticatedRequest).mockClear();
    expect(() =>
      updateBlock(id, block, {
        content: {
          type: "CTA",
          schemaVersion: 1,
          data: {
            title: "Contact",
            description: "",
            button: { label: "Click", href: "javascript:alert(1)" },
          },
        },
      }),
    ).toThrow();
    expect(authenticatedRequest).not.toHaveBeenCalled();
  });
});
