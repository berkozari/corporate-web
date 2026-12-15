import { describe, expect, it, vi } from "vitest";
vi.mock("@/services/api/authenticated-api", () => ({ authenticatedRequest: vi.fn() }));
import { authenticatedRequest } from "@/services/api/authenticated-api";
import {
  revisionKeys,
  getRevisionHistory,
  transitionRevision,
  publishRevision,
  issueRevisionPreview,
  restoreRevision,
  retryRevisionSchedule,
  revokeRevisionPreview,
} from "@/features/pages/services/revisions.api";
const id = "550e8400-e29b-41d4-a716-446655440000";
const revisionId = "550e8400-e29b-41d4-a716-446655440001";
const base = `/admin/pages/${id}/revisions`;
const target = { revisionId, expectedVersion: 4 };
describe("Revision API", () => {
  it("isolates workspace cache by session and page", () => {
    expect(revisionKeys.workspace("a", id)).not.toEqual(revisionKeys.workspace("b", id));
    expect(revisionKeys.workspace("a", id)).not.toEqual(revisionKeys.workspace("a", revisionId));
  });
  it("passes history pagination and cancellation signal", () => {
    const signal = new AbortController().signal;
    void getRevisionHistory(id, 5, signal);
    expect(authenticatedRequest).toHaveBeenLastCalledWith(`${base}/history`, expect.anything(), {
      params: { limit: 20, beforeNumber: 5 },
      signal,
    });
  });
  it("preserves expected version in transitions", () => {
    void transitionRevision(id, { ...target, action: "APPROVE" });
    expect(authenticatedRequest).toHaveBeenLastCalledWith(
      `${base}/working/transition`,
      expect.anything(),
      { method: "POST", data: { ...target, action: "APPROVE" } },
    );
  });
  it("rejects missing request-changes note and invalid IDs before network", () => {
    vi.mocked(authenticatedRequest).mockClear();
    expect(() => transitionRevision(id, { ...target, action: "REQUEST_CHANGES" })).toThrow();
    expect(() => publishRevision("../pages", target)).toThrow();
    expect(authenticatedRequest).not.toHaveBeenCalled();
  });
  it("issues preview credentials only in POST body", () => {
    void issueRevisionPreview(id, { ...target, locale: "tr", ttlSeconds: 900 });
    expect(authenticatedRequest).toHaveBeenLastCalledWith(
      `${base}/working/preview-tokens`,
      expect.anything(),
      { method: "POST", data: { ...target, locale: "tr", ttlSeconds: 900 } },
    );
  });
  it("uses scoped token revocation", () => {
    void revokeRevisionPreview(id, revisionId);
    expect(authenticatedRequest).toHaveBeenLastCalledWith(
      `${base}/working/preview-tokens/${revisionId}`,
      expect.anything(),
      { method: "DELETE" },
    );
  });
  it("uses the dedicated restore endpoint", () => {
    void restoreRevision(id, { sourceRevisionId: revisionId, note: "Restore" });
    expect(authenticatedRequest).toHaveBeenLastCalledWith(`${base}/restore`, expect.anything(), {
      method: "POST",
      data: { sourceRevisionId: revisionId, note: "Restore" },
    });
  });
  it("uses the dedicated retry endpoint and current generation", () => {
    const data = { ...target, scheduledAt: "2026-12-16T11:00:00.000Z" };
    void retryRevisionSchedule(id, data);
    expect(authenticatedRequest).toHaveBeenLastCalledWith(
      `${base}/working/retry-schedule`,
      expect.anything(),
      { method: "POST", data },
    );
  });
});
