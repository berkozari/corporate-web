// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoginData } from "@corporate-web/contracts";
import { CorporateContentPage } from "@/pages/corporate-content/CorporateContentPage";
import { RequirePermission } from "@/app/router/guards";
import { permissions } from "@/features/auth/utils/permissions";
import { authStore } from "@/stores/auth.store";
import { ApiError } from "@/services/api/api-error";
import * as api from "@/features/corporate-content/services/content.api";
vi.mock("@/features/corporate-content/services/content.api", async (original) => ({
  ...(await original<typeof api>()),
  listContent: vi.fn(),
  getEditor: vi.fn(),
  createContent: vi.fn(),
  updateContent: vi.fn(),
  saveTranslation: vi.fn(),
  deleteTranslation: vi.fn(),
  saveCover: vi.fn(),
  deleteContent: vi.fn(),
  listRelations: vi.fn(),
  getRelation: vi.fn(),
}));
vi.mock("@/features/media/components/MediaPicker", () => ({
  MediaPicker: ({
    onSelect,
    onClose,
  }: {
    onSelect: (ids: string[]) => void;
    onClose: () => void;
  }) => (
    <button
      onClick={() => {
        onSelect(["550e8400-e29b-41d4-a716-446655440002"]);
        onClose();
      }}
    >
      Choose fixture image
    </button>
  ),
}));
vi.mock("@/features/corporate-content/components/CoverPreview", () => ({
  CoverPreview: ({ id }: { id: string }) => <p>{id}</p>,
}));
const id = "550e8400-e29b-41d4-a716-446655440000";
const relationId = "550e8400-e29b-41d4-a716-446655440001";
const imageId = "550e8400-e29b-41d4-a716-446655440002";
const date = "2026-12-15T00:00:00.000Z";
const login: LoginData = {
  user: { id, email: "admin@example.com", displayName: "Admin", role: "ADMIN" },
  accessToken: "fixture-access-token",
  csrfToken: "fixture-csrf-token",
  expiresIn: 900,
  tokenType: "Bearer",
};
const detail: api.ContentDetail = {
  id,
  title: "Example",
  slug: "example",
  summary: "Summary",
  body: "Body",
  position: 1,
  isVisible: false,
  isFeatured: false,
  updatedAt: date,
};
const pagination = {
  page: 1,
  limit: 20,
  total: 1,
  totalPages: 1,
  hasNextPage: false,
  hasPreviousPage: false,
};
let client: QueryClient;
function show(kind: api.ContentKind = "services") {
  const permission =
    kind === "services"
      ? permissions.services.read
      : kind === "projects"
        ? permissions.projects.read
        : permissions.caseStudies.read;
  const router = createMemoryRouter([
    {
      path: "/",
      element: (
        <RequirePermission permissions={[permission]}>
          <CorporateContentPage kind={kind} />
        </RequirePermission>
      ),
    },
    { path: "/other", element: <h1>Other page</h1> },
  ]);
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}
async function openExisting() {
  fireEvent.click(await screen.findByRole("button", { name: "Edit Example" }));
  await screen.findByLabelText("EN Title");
}
function change(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
beforeEach(() => {
  vi.resetAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const generation = authStore.getState().beginTransition();
  authStore.getState().acceptSession(generation, login);
  vi.mocked(api.listContent).mockResolvedValue({
    success: true,
    data: [detail],
    meta: { pagination },
  });
  vi.mocked(api.getEditor).mockResolvedValue({ detail, translation: null, coverMediaId: null });
  vi.mocked(api.getRelation).mockResolvedValue("Example client");
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  client.clear();
  authStore.getState().clearSession(authStore.getState().generation);
  vi.restoreAllMocks();
});
describe("Service and portfolio admin UI", () => {
  it("loads and filters the content list", async () => {
    show();
    await screen.findByText("Example");
    change("Search", "example");
    fireEvent.click(screen.getByRole("button", { name: /^Search$/ }));
    await waitFor(() =>
      expect(api.listContent).toHaveBeenCalledWith(
        "services",
        expect.objectContaining({ search: "example", page: 1 }),
        expect.any(AbortSignal),
      ),
    );
  });
  it("creates the English record before enabling translation and media", async () => {
    vi.mocked(api.createContent).mockResolvedValue({ success: true, data: detail });
    show();
    fireEvent.click(await screen.findByRole("button", { name: "New service" }));
    expect(screen.queryByLabelText("TR Title")).toBeNull();
    change("EN Title", "Example");
    change("EN Slug", "example");
    fireEvent.click(screen.getByRole("button", { name: "Create service" }));
    await screen.findByLabelText("TR Title");
    expect(api.createContent).toHaveBeenCalledWith(
      "services",
      expect.objectContaining({ title: "Example", slug: "example", isVisible: false }),
    );
  });
  it("saves English PATCH without overwriting untouched fields", async () => {
    vi.mocked(api.updateContent).mockResolvedValue({
      success: true,
      data: { ...detail, title: "Changed" },
    });
    show();
    await openExisting();
    change("EN Title", "Changed");
    fireEvent.click(screen.getByRole("button", { name: "Save English" }));
    await screen.findByText("English content saved.");
    expect(api.updateContent).toHaveBeenCalledWith("services", id, { title: "Changed" });
  });
  it("saves Turkish content separately and retains English changes", async () => {
    vi.mocked(api.saveTranslation).mockResolvedValue({
      success: true,
      data: { locale: "tr", title: "Hizmet", slug: "hizmet", summary: "", body: "" },
    });
    show();
    await openExisting();
    change("EN Title", "Unsaved English");
    change("TR Title", "Hizmet");
    change("TR Slug", "hizmet");
    fireEvent.click(screen.getByRole("button", { name: "Save Turkish" }));
    await screen.findByText("Turkish translation saved.");
    expect(api.updateContent).not.toHaveBeenCalled();
    expect(screen.getByText("Unsaved English changes")).toBeTruthy();
  });
  it("requires an explicit cover save after media selection", async () => {
    vi.mocked(api.saveCover).mockResolvedValue({ success: true, data: { coverMediaId: imageId } });
    show();
    await openExisting();
    fireEvent.click(screen.getByRole("button", { name: "Select cover image" }));
    fireEvent.click(screen.getByRole("button", { name: "Choose fixture image" }));
    expect(api.saveCover).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save cover" }));
    await screen.findByText("Cover image saved.");
    expect(api.saveCover).toHaveBeenCalledWith("services", id, imageId);
  });
  it("selects a client for a project using paginated choices", async () => {
    vi.mocked(api.listRelations).mockResolvedValue({
      items: [{ id: relationId, label: "Example client" }],
      pagination,
    });
    vi.mocked(api.getEditor).mockResolvedValue({
      detail: { ...detail, clientId: null },
      translation: null,
      coverMediaId: null,
    });
    vi.mocked(api.updateContent).mockResolvedValue({
      success: true,
      data: { ...detail, clientId: relationId },
    });
    show("projects");
    await openExisting();
    fireEvent.click(screen.getByRole("button", { name: "Select client" }));
    fireEvent.click(await screen.findByRole("button", { name: /Example client/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save English" }));
    await screen.findByText("English content saved.");
    expect(api.updateContent).toHaveBeenCalledWith("projects", id, { clientId: relationId });
  });
  it("keeps the case study project immutable after creation", async () => {
    vi.mocked(api.getEditor).mockResolvedValue({
      detail: { ...detail, projectId: relationId, problem: "P", solution: "S", outcome: "O" },
      translation: null,
      coverMediaId: null,
    });
    show("case-studies");
    await openExisting();
    expect(screen.getByText("This relation cannot be changed after creation.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Select project" })).toBeNull();
    expect(screen.getByLabelText("EN Problem")).toBeTruthy();
  });
  it("retains the editor after a conflict and protects unsaved navigation", async () => {
    vi.mocked(api.updateContent).mockRejectedValue(
      new ApiError({ kind: "http", status: 409, code: "CONFLICT", message: "Conflict" }),
    );
    const router = show();
    await openExisting();
    change("EN Title", "Changed");
    fireEvent.click(screen.getByRole("button", { name: "Save English" }));
    await screen.findByText(/Conflict: the slug/);
    await act(async () => {
      await router.navigate("/other");
    });
    await screen.findByRole("alertdialog", { name: "Unsaved changes" });
    fireEvent.click(screen.getByRole("button", { name: "Stay" }));
    expect(screen.getByLabelText("EN Title")).toBeTruthy();
  });
  it("blocks retry after an ambiguous create result", async () => {
    vi.mocked(api.createContent).mockRejectedValue(
      new ApiError({ kind: "timeout", code: "TIMEOUT", message: "Timeout" }),
    );
    show();
    fireEvent.click(await screen.findByRole("button", { name: "New service" }));
    change("EN Title", "Example");
    change("EN Slug", "example");
    fireEvent.click(screen.getByRole("button", { name: "Create service" }));
    await screen.findByText(/Further writes are disabled/);
    expect(
      (screen.getByRole("button", { name: "Create service" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
  it("keeps the project editor open after a referenced-delete conflict", async () => {
    vi.mocked(api.deleteContent).mockRejectedValue(
      new ApiError({ kind: "http", status: 409, code: "CONFLICT", message: "Conflict" }),
    );
    show("projects");
    await openExisting();
    fireEvent.click(screen.getByRole("button", { name: "Delete project" }));
    await screen.findByText(/Conflict: the slug/);
    expect(screen.getByLabelText("EN Title")).toBeTruthy();
  });
  it("deletes a saved translation without modifying the English record", async () => {
    vi.mocked(api.getEditor).mockResolvedValue({
      detail,
      translation: { locale: "tr", title: "Hizmet", slug: "hizmet", summary: "", body: "" },
      coverMediaId: null,
    });
    vi.mocked(api.deleteTranslation).mockResolvedValue(undefined);
    show();
    await openExisting();
    fireEvent.click(screen.getByRole("button", { name: "Delete Turkish translation" }));
    await screen.findByText("Missing translation");
    expect(api.deleteTranslation).toHaveBeenCalledWith("services", id);
    expect(api.updateContent).not.toHaveBeenCalled();
  });
  it("removes a saved cover only after explicit save", async () => {
    vi.mocked(api.getEditor).mockResolvedValue({
      detail,
      translation: null,
      coverMediaId: imageId,
    });
    vi.mocked(api.saveCover).mockResolvedValue({ success: true, data: { coverMediaId: null } });
    show();
    await openExisting();
    fireEvent.click(screen.getByRole("button", { name: "Remove cover" }));
    expect(api.saveCover).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save cover" }));
    await screen.findByText("Cover image saved.");
    expect(api.saveCover).toHaveBeenCalledWith("services", id, null);
  });
  it("denies non-admin direct access without fetching content", async () => {
    authStore.getState().rotateSession(authStore.getState().generation, {
      ...login,
      user: { ...login.user, role: "EDITOR" },
    });
    show();
    await waitFor(() => expect(screen.queryByRole("button", { name: "New service" })).toBeNull());
    expect(api.listContent).not.toHaveBeenCalled();
  });
});
