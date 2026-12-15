// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoginData } from "@corporate-web/contracts";
import { authStore } from "@/stores/auth.store";
import { ApiError } from "@/services/api/api-error";
import { ContentLibrary } from "@/features/corporate-content/components/ContentLibrary";
import { listContent } from "@/features/corporate-content/services/content.api";
import { EditorialBatch } from "@/features/corporate-content/components/EditorialBatch";
import { saveEditorialBatch } from "@/features/corporate-content/services/editorial.api";
vi.mock("@/features/corporate-content/services/content.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/corporate-content/services/content.api")>()),
  listContent: vi.fn(),
}));
vi.mock("@/features/corporate-content/services/editorial.api", () => ({
  saveEditorialBatch: vi.fn(),
}));
const id = "550e8400-e29b-41d4-a716-446655440000",
  second = "550e8400-e29b-41d4-a716-446655440001";
const login: LoginData = {
  user: { id, email: "admin@example.com", displayName: "Admin", role: "ADMIN" },
  accessToken: "fixture-access-token",
  csrfToken: "fixture-csrf-token",
  expiresIn: 900,
  tokenType: "Bearer",
};
const rows = [
  {
    id,
    question: "First",
    position: 2,
    isVisible: false,
    isFeatured: false,
    updatedAt: "2026-12-15T00:00:00.000Z",
  },
  {
    id: second,
    question: "Second",
    position: 3,
    isVisible: false,
    isFeatured: false,
    updatedAt: "2026-12-15T00:00:00.000Z",
  },
];
let client: QueryClient;
const close = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const generation = authStore.getState().beginTransition();
  authStore.getState().acceptSession(generation, login);
});
afterEach(() => {
  cleanup();
  client.clear();
  authStore.getState().clearSession(authStore.getState().generation);
  vi.restoreAllMocks();
});
function show() {
  const scope = authStore.getState().session?.scopeId;
  if (!scope) throw new Error("Fixture session missing");
  const router = createMemoryRouter([
    { path: "/", element: <EditorialBatch scope={scope} kind="faqs" rows={rows} close={close} /> },
    { path: "/other", element: <h1>Other</h1> },
  ]);
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}
describe("Editorial batch controls", () => {
  it("saves changed positions and bulk flags in a single request", async () => {
    vi.mocked(saveEditorialBatch).mockResolvedValue({ success: true, data: { updated: 2 } });
    show();
    fireEvent.change(screen.getByLabelText("Position First (1)"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Select all on page" }));
    fireEvent.click(screen.getByRole("button", { name: "Show selected" }));
    expect(saveEditorialBatch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save editorial changes" }));
    await waitFor(() => expect(close).toHaveBeenCalledWith(2));
    expect(saveEditorialBatch).toHaveBeenCalledTimes(1);
    expect(saveEditorialBatch).toHaveBeenCalledWith("faqs", {
      items: [
        {
          id,
          expected: { position: 2, isVisible: false, isFeatured: false },
          next: { position: 0, isVisible: true, isFeatured: false },
        },
        {
          id: second,
          expected: { position: 3, isVisible: false, isFeatured: false },
          next: { position: 3, isVisible: true, isFeatured: false },
        },
      ],
    });
  });
  it("preserves the draft and locks further writes on conflict", async () => {
    vi.mocked(saveEditorialBatch).mockRejectedValue(
      new ApiError({
        kind: "http",
        status: 409,
        code: "EDITORIAL_STATE_CONFLICT",
        message: "Conflict",
      }),
    );
    show();
    fireEvent.click(screen.getByLabelText("Featured First (1)"));
    fireEvent.click(screen.getByRole("button", { name: "Save editorial changes" }));
    await screen.findByRole("alert");
    expect((screen.getByLabelText("Featured First (1)") as HTMLInputElement).checked).toBe(true);
    expect(
      (screen.getByRole("button", { name: "Save editorial changes" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(close).not.toHaveBeenCalled();
  });
  it("resets local changes without sending a request", () => {
    show();
    fireEvent.click(screen.getByLabelText("Visible First (1)"));
    fireEvent.click(screen.getByRole("button", { name: "Reset changes" }));
    expect((screen.getByLabelText("Visible First (1)") as HTMLInputElement).checked).toBe(false);
    expect(saveEditorialBatch).not.toHaveBeenCalled();
  });
  it("opens the batch view from the list and refreshes the same page after saving", async () => {
    const pagination = {
      page: 1,
      limit: 20,
      total: 2,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    };
    vi.mocked(listContent).mockResolvedValue({ success: true, data: rows, meta: { pagination } });
    vi.mocked(saveEditorialBatch).mockResolvedValue({ success: true, data: { updated: 1 } });
    const scope = authStore.getState().session?.scopeId;
    if (!scope) throw new Error("Fixture session missing");
    const router = createMemoryRouter([
      { path: "/", element: <ContentLibrary scope={scope} kind="faqs" /> },
    ]);
    render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    await screen.findByRole("button", { name: "Edit First" });
    fireEvent.click(screen.getByRole("button", { name: "Edit ordering & flags" }));
    fireEvent.click(screen.getByLabelText("Featured First (1)"));
    fireEvent.click(screen.getByRole("button", { name: "Save editorial changes" }));
    await screen.findByText("1 editorial records saved.");
    await waitFor(() => expect(listContent).toHaveBeenCalledTimes(2));
  });
  it("asks before discarding local changes", () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    show();
    fireEvent.click(screen.getByLabelText("Visible First (1)"));
    fireEvent.click(screen.getByRole("button", { name: "Back to list" }));
    expect(window.confirm).toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });
});
