import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/services/api/authenticated-api", () => ({ authenticatedRequest: vi.fn() }));
import { authenticatedRequest } from "@/services/api/authenticated-api";
import { saveEditorialBatch } from "@/features/corporate-content/services/editorial.api";
import {
  makeEditorialDrafts,
  makeEditorialBatch,
  editorialChanges,
} from "@/features/corporate-content/utils/editorial-batch";
const id = "550e8400-e29b-41d4-a716-446655440000";
const rows = [
  {
    id,
    title: "One",
    position: 2,
    isVisible: true,
    isFeatured: false,
    updatedAt: "2026-12-15T00:00:00.000Z",
  },
];
beforeEach(() => {
  vi.resetAllMocks();
});
describe("Editorial batch editor", () => {
  it("omits unchanged records", () =>
    expect(editorialChanges(rows, makeEditorialDrafts(rows))).toEqual([]));
  it("sends only editorial state and preserves zero/false", () => {
    const drafts = makeEditorialDrafts(rows);
    drafts[0] = { ...drafts[0]!, position: "0", isVisible: false };
    expect(makeEditorialBatch(rows, drafts)).toEqual({
      items: [
        {
          id,
          expected: { position: 2, isVisible: true, isFeatured: false },
          next: { position: 0, isVisible: false, isFeatured: false },
        },
      ],
    });
  });
  it("rejects blank positions", () => {
    const drafts = makeEditorialDrafts(rows);
    drafts[0] = { ...drafts[0]!, position: "" };
    expect(() => makeEditorialBatch(rows, drafts)).toThrow();
  });
  it("uses one PATCH and never sends invalid input", () => {
    const drafts = makeEditorialDrafts(rows);
    drafts[0] = { ...drafts[0]!, isFeatured: true };
    const input = makeEditorialBatch(rows, drafts);
    void saveEditorialBatch("faqs", input);
    expect(authenticatedRequest).toHaveBeenCalledWith(
      "/admin/faqs/editorial-batch",
      expect.anything(),
      { method: "PATCH", data: input },
    );
    expect(() => saveEditorialBatch("faqs", { items: [] })).toThrow();
    expect(authenticatedRequest).toHaveBeenCalledTimes(1);
  });
});
