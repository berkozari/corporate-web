// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  name: "Example",
  role: "Engineer",
  bio: "Bio",
  question: "Question?",
  answer: "Answer",
  authorName: "Example",
  authorRole: "Director",
  quote: "Quote",
  description: "Description",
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
type ReferenceKind = "team-members" | "faqs" | "testimonials" | "clients";
function show(kind: ReferenceKind) {
  const permission = {
    "team-members": permissions.teamMembers.read,
    faqs: permissions.faqs.read,
    testimonials: permissions.testimonials.read,
    clients: permissions.clients.read,
  }[kind];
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
async function openExisting(name: string, label: string) {
  fireEvent.click(await screen.findByRole("button", { name: `Edit ${name}` }));
  await screen.findByLabelText(label);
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
describe("Team, FAQ, testimonial and client admin UI", () => {
  it("edits team members and excludes the shared name from translation", async () => {
    vi.mocked(api.saveTranslation).mockResolvedValue({
      success: true,
      data: { locale: "tr", role: "Mühendis", bio: "Biyografi" },
    });
    show("team-members");
    await openExisting("Example", "EN Name");
    expect(screen.queryByLabelText("TR Name")).toBeNull();
    change("TR Role", "Mühendis");
    change("TR Biography", "Biyografi");
    fireEvent.click(screen.getByRole("button", { name: "Save Turkish" }));
    await screen.findByText("Turkish translation saved.");
    expect(api.saveTranslation).toHaveBeenCalledWith("team-members", id, {
      locale: "tr",
      role: "Mühendis",
      bio: "Biyografi",
    });
  });
  it.each([
    [
      "team-members",
      "EN Name",
      "Select profile photo",
      "Save profile photo",
      "Profile photo saved.",
    ],
    ["clients", "EN Name", "Select logo", "Save logo", "Client logo saved."],
  ] as const)(
    "saves %s media only after confirmation",
    async (kind, label, select, save, message) => {
      vi.mocked(api.saveCover).mockResolvedValue({
        success: true,
        data: { coverMediaId: imageId },
      });
      show(kind);
      await openExisting("Example", label);
      fireEvent.click(screen.getByRole("button", { name: select }));
      fireEvent.click(screen.getByRole("button", { name: "Choose fixture image" }));
      expect(api.saveCover).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: save }));
      await screen.findByText(message);
      expect(api.saveCover).toHaveBeenCalledWith(kind, id, imageId);
    },
  );
  it("creates an FAQ and does not display media controls", async () => {
    vi.mocked(api.createContent).mockResolvedValue({ success: true, data: detail });
    show("faqs");
    fireEvent.click(await screen.findByRole("button", { name: "New FAQ" }));
    change("EN Question", "Question?");
    change("EN Answer", "Answer");
    fireEvent.click(screen.getByRole("button", { name: "Create FAQ" }));
    await screen.findByLabelText("TR Question");
    expect(api.createContent).toHaveBeenCalledWith(
      "faqs",
      expect.objectContaining({ question: "Question?", answer: "Answer" }),
    );
    expect(screen.queryByRole("button", { name: /Select (cover|logo|profile)/ })).toBeNull();
    expect(screen.queryByLabelText("EN Slug")).toBeNull();
  });
  it("uses FAQ-specific ordering and list labels", async () => {
    show("faqs");
    await screen.findByRole("button", { name: "Edit Question?" });
    const sort = screen.getByLabelText("Sort by") as HTMLSelectElement;
    expect(Array.from(sort.options, (option) => option.value)).toEqual([
      "position",
      "question",
      "createdAt",
      "updatedAt",
    ]);
    fireEvent.change(sort, { target: { value: "question" } });
    await waitFor(() =>
      expect(api.listContent).toHaveBeenCalledWith(
        "faqs",
        expect.objectContaining({ sortBy: "question" }),
        expect.any(AbortSignal),
      ),
    );
  });
  it("assigns a testimonial client and excludes shared and media fields", async () => {
    vi.mocked(api.listRelations).mockResolvedValue({
      items: [{ id: relationId, label: "Example client" }],
      pagination,
    });
    vi.mocked(api.updateContent).mockResolvedValue({
      success: true,
      data: { ...detail, clientId: relationId },
    });
    show("testimonials");
    await openExisting("Example", "EN Author name");
    expect(screen.queryByLabelText("TR Author name")).toBeNull();
    expect(screen.queryByRole("button", { name: /Select (cover|logo|profile)/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Select client" }));
    fireEvent.click(await screen.findByRole("button", { name: /Example client/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save English" }));
    await screen.findByText("English content saved.");
    expect(api.updateContent).toHaveBeenCalledWith("testimonials", id, { clientId: relationId });
  });
  it("retains the client and logo when a referenced delete returns 409", async () => {
    vi.mocked(api.getEditor).mockResolvedValue({
      detail,
      translation: null,
      coverMediaId: imageId,
    });
    vi.mocked(api.deleteContent).mockRejectedValue(
      new ApiError({ kind: "http", status: 409, code: "CONFLICT", message: "Conflict" }),
    );
    show("clients");
    await openExisting("Example", "EN Name");
    fireEvent.click(screen.getByRole("button", { name: "Delete client" }));
    await screen.findByText(/Conflict: the slug/);
    expect(screen.getByLabelText("EN Name")).toBeTruthy();
    expect(screen.getByText(imageId)).toBeTruthy();
    expect(api.saveCover).not.toHaveBeenCalled();
  });
  it.each(["team-members", "faqs", "testimonials", "clients"] as const)(
    "denies direct %s access for EDITOR",
    async (kind) => {
      authStore.getState().rotateSession(authStore.getState().generation, {
        ...login,
        user: { ...login.user, role: "EDITOR" },
      });
      show(kind);
      await waitFor(() => expect(screen.queryByRole("button", { name: /^New / })).toBeNull());
      expect(api.listContent).not.toHaveBeenCalled();
    },
  );
});
