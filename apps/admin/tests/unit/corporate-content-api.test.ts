import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/services/api/authenticated-api", () => ({ authenticatedRequest: vi.fn() }));
import { authenticatedRequest } from "@/services/api/authenticated-api";
import {
  createContent,
  deleteContent,
  deleteTranslation,
  getEditor,
  listContent,
  listRelations,
  saveCover,
  saveTranslation,
  updateContent,
} from "@/features/corporate-content/services/content.api";
const id = "550e8400-e29b-41d4-a716-446655440000";
const signal = new AbortController().signal;
beforeEach(() => {
  vi.resetAllMocks();
});
describe("Corporate content API adapter", () => {
  it("sends parsed query filters and cancellation", () => {
    void listContent("services", { isVisible: "false", page: 2 }, signal);
    expect(authenticatedRequest).toHaveBeenCalledWith("/admin/services", expect.anything(), {
      params: { page: 2, limit: 20, isVisible: false, sortBy: "position", sortOrder: "asc" },
      signal,
    });
  });
  it("uses POST with shared create defaults", () => {
    void createContent("projects", { title: "Project", slug: "project" });
    expect(authenticatedRequest).toHaveBeenCalledWith("/admin/projects", expect.anything(), {
      method: "POST",
      data: {
        title: "Project",
        slug: "project",
        summary: "",
        body: "",
        position: 0,
        isVisible: false,
        isFeatured: false,
        clientId: null,
      },
    });
  });
  it("rejects immutable relations and invalid path IDs before network", () => {
    expect(() => updateContent("case-studies", id, { projectId: id })).toThrow();
    expect(() => deleteContent("services", "../pages")).toThrow();
    expect(authenticatedRequest).not.toHaveBeenCalled();
  });
  it("uses independent translation and media mutations", () => {
    void saveTranslation("services", id, { locale: "tr", title: "Hizmet", slug: "hizmet" });
    expect(authenticatedRequest).toHaveBeenLastCalledWith(
      `/admin/services/${id}/translations/tr`,
      expect.anything(),
      {
        method: "PUT",
        data: { locale: "tr", title: "Hizmet", slug: "hizmet", summary: "", body: "" },
      },
    );
    void saveCover("services", id, null);
    expect(authenticatedRequest).toHaveBeenLastCalledWith(
      `/admin/services/${id}/media`,
      expect.anything(),
      { method: "PATCH", data: { coverMediaId: null } },
    );
    void deleteTranslation("services", id);
    expect(authenticatedRequest).toHaveBeenLastCalledWith(
      `/admin/services/${id}/translations/tr`,
      expect.anything(),
      { method: "DELETE" },
    );
  });
  it("loads content, translation and media with the same cancellation signal", async () => {
    const detail = { id, title: "Service", slug: "service" };
    vi.mocked(authenticatedRequest)
      .mockResolvedValueOnce({ data: detail })
      .mockResolvedValueOnce({ data: [] })
      .mockResolvedValueOnce({ data: { coverMediaId: null } });
    expect(await getEditor("services", id, signal)).toEqual({
      detail,
      translation: null,
      coverMediaId: null,
    });
    expect(authenticatedRequest).toHaveBeenCalledTimes(3);
    expect(authenticatedRequest).toHaveBeenCalledWith(
      `/admin/services/${id}/translations`,
      expect.anything(),
      { signal },
    );
    expect(authenticatedRequest).toHaveBeenCalledWith(
      `/admin/services/${id}/media`,
      expect.anything(),
      { signal },
    );
  });
  it("paginates client choices instead of retrieving all records", async () => {
    const pagination = {
      page: 2,
      limit: 10,
      total: 11,
      totalPages: 2,
      hasNextPage: false,
      hasPreviousPage: true,
    };
    vi.mocked(authenticatedRequest).mockResolvedValueOnce({
      data: [{ id, name: "Client" }],
      meta: { pagination },
    });
    expect(await listRelations("clients", { page: 2, limit: 10 }, signal)).toEqual({
      items: [{ id, label: "Client" }],
      pagination,
    });
    expect(authenticatedRequest).toHaveBeenCalledWith("/admin/clients", expect.anything(), {
      params: { page: 2, limit: 10, sortBy: "position", sortOrder: "asc" },
      signal,
    });
  });
});
