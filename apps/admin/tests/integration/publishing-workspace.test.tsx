// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoginData } from "@corporate-web/contracts";
import { PublishingWorkspace } from "@/features/pages/components/PublishingWorkspace";
import * as api from "@/features/pages/services/revisions.api";
import { authStore } from "@/stores/auth.store";
vi.mock("@/features/pages/services/revisions.api", async (original) => ({
  ...(await original<typeof api>()),
  getWorkingRevision: vi.fn(),
  getLatestRevision: vi.fn(),
  getRevisionHistory: vi.fn(),
  getRevisionExecution: vi.fn(),
  replaceRevision: vi.fn(),
  transitionRevision: vi.fn(),
}));
vi.mock("@/features/pages/components/PageMediaFields", () => ({ PageMediaFields: () => null }));
const id = "550e8400-e29b-41d4-a716-446655440000";
const rid = "550e8400-e29b-41d4-a716-446655440001";
const date = "2026-12-15T00:00:00.000Z";
const login: LoginData = {
  user: { id, email: "admin@example.com", displayName: "Admin", role: "ADMIN" },
  accessToken: "fixture-access-token",
  csrfToken: "fixture-csrf-token",
  expiresIn: 900,
  tokenType: "Bearer",
};
const revision: NonNullable<Awaited<ReturnType<typeof api.getWorkingRevision>>>["data"] = {
  id: rid,
  pageId: id,
  number: 2,
  state: "DRAFT",
  lockVersion: 3,
  snapshotVersion: 1,
  snapshot: {
    page: { title: "About", slug: "about", body: "", seoTitle: null, seoDescription: null },
    translations: [],
    blocks: [],
    mediaReferences: [],
  },
  scheduledAt: null,
  createdAt: date,
  updatedAt: date,
};
let client: QueryClient;
let router: ReturnType<typeof createMemoryRouter>;
function open(state: "DRAFT" | "APPROVED" | null) {
  const scope = authStore.getState().session?.scopeId;
  if (!scope) throw new Error("Missing session fixture");
  vi.mocked(api.getWorkingRevision).mockResolvedValue(
    state ? { success: true, data: { ...revision, state } } : null,
  );
  vi.mocked(api.getRevisionHistory).mockResolvedValue({
    success: true,
    data: {
      pageId: id,
      pageStatus: "PUBLISHED",
      items: state
        ? [
            {
              id: rid,
              number: 2,
              state,
              lockVersion: 3,
              legacyBaseline: false,
              archivedAt: null,
              publishedAt: null,
              createdAt: date,
            },
          ]
        : [],
      nextBeforeNumber: null,
    },
  });
  router = createMemoryRouter(
    [{ path: "/", element: <PublishingWorkspace scope={scope} id={id} close={vi.fn()} /> }],
    { initialEntries: ["/"] },
  );
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  vi.resetAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  authStore.getState().acceptSession(authStore.getState().beginTransition(), login);
  vi.mocked(api.getLatestRevision).mockResolvedValue(null);
});
afterEach(() => {
  cleanup();
  router?.dispose();
  client.clear();
  authStore.getState().clearSession(authStore.getState().generation);
  vi.restoreAllMocks();
});
describe("Publishing workspace", () => {
  it("shows draft creation only when no working revision exists", async () => {
    open(null);
    await screen.findByRole("button", { name: "Create working draft" });
    expect(screen.queryByRole("button", { name: "Publish now" })).toBeNull();
  });
  it("blocks transitions while a draft has unsaved edits", async () => {
    open("DRAFT");
    const review = await screen.findByRole<HTMLButtonElement>("button", {
      name: "Submit for review",
    });
    expect(review.disabled).toBe(false);
    fireEvent.change(screen.getByLabelText("title"), { target: { value: "Edited" } });
    expect(review.disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Save revision" }).disabled).toBe(
      false,
    );
    expect(api.transitionRevision).not.toHaveBeenCalled();
  });
  it("locks content editing for approved revisions", async () => {
    open("APPROVED");
    await screen.findByRole("button", { name: "Publish now" });
    expect(screen.queryByRole("button", { name: "Submit for review" })).toBeNull();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Save revision" }).disabled).toBe(
      true,
    );
  });
});
