import { describe, expect, it, vi } from "vitest";
vi.mock("@/services/api/authenticated-api", () => ({ authenticatedRequest: vi.fn() }));
import { authenticatedRequest } from "@/services/api/authenticated-api";
import {
  deletePage,
  listPages,
  pageKeys,
  publishPage,
  unpublishPage,
} from "@/features/pages/services/pages.api";
import { availablePageActions, buildPageListQuery } from "@/features/pages/utils/page-list";
const id = "550e8400-e29b-41d4-a716-446655440000";
describe("Page list", () => {
  it("allows draft actions only", () => {
    expect(availablePageActions("DRAFT")).toEqual(["publish", "delete"]);
  });
  it("allows only unpublish on published pages", () => {
    expect(availablePageActions("PUBLISHED")).toEqual(["unpublish"]);
  });
  it("normalizes blank search", () => {
    expect(buildPageListQuery(1, "  ", undefined, "updatedAt", "desc")).toEqual({
      page: 1,
      limit: 20,
      sortBy: "updatedAt",
      sortOrder: "desc",
    });
  });
  it("retains search and filters", () => {
    expect(buildPageListQuery(2, " About ", "DRAFT", "title", "asc")).toEqual({
      page: 2,
      limit: 20,
      search: "About",
      status: "DRAFT",
      sortBy: "title",
      sortOrder: "asc",
    });
  });
  it("rejects invalid pagination", () => {
    expect(() => buildPageListQuery(0, "", undefined, "title", "asc")).toThrow();
  });
  it("isolates session cache keys", () => {
    const query = buildPageListQuery(1, "", undefined, "title", "asc");
    expect(pageKeys.list("a", query)).not.toEqual(pageKeys.list("b", query));
  });
  it("uses a separate key per list filter", () => {
    expect(pageKeys.list("a", buildPageListQuery(1, "", "DRAFT", "title", "asc"))).not.toEqual(
      pageKeys.list("a", buildPageListQuery(1, "", "PUBLISHED", "title", "asc")),
    );
  });
  it("passes the validated query and abort signal", () => {
    const signal = new AbortController().signal;
    const query = buildPageListQuery(2, "test", "DRAFT", "slug", "asc");
    void listPages(query, signal);
    expect(authenticatedRequest).toHaveBeenLastCalledWith("/admin/pages", expect.anything(), {
      params: query,
      signal,
    });
  });
  it("uses POST for publish", () => {
    void publishPage(id);
    expect(authenticatedRequest).toHaveBeenLastCalledWith(
      `/admin/pages/${id}/publish`,
      expect.anything(),
      { method: "POST", data: {} },
    );
  });
  it("uses POST for unpublish", () => {
    void unpublishPage(id);
    expect(authenticatedRequest).toHaveBeenLastCalledWith(
      `/admin/pages/${id}/unpublish`,
      expect.anything(),
      { method: "POST", data: {} },
    );
  });
  it("uses DELETE for deletion", () => {
    void deletePage(id);
    expect(authenticatedRequest).toHaveBeenLastCalledWith(`/admin/pages/${id}`, expect.anything(), {
      method: "DELETE",
    });
  });
  it("rejects invalid IDs before request", () => {
    expect(() => deletePage("../media")).toThrow();
  });
});
