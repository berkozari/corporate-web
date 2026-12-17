// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoginData, MediaAssetData } from "@corporate-web/contracts";
import { MediaLibrary } from "@/features/media/components/MediaLibrary";
import * as api from "@/features/media/services/media.api";
import { authStore } from "@/stores/auth.store";
vi.mock("@/features/media/services/media.api", async (original) => ({
  ...(await original<typeof api>()),
  listMedia: vi.fn(),
  getMedia: vi.fn(),
  getPreview: vi.fn(),
  uploadMedia: vi.fn(),
}));
const date = "2026-01-01T12:00:00.000Z";
const login: LoginData = {
  user: {
    id: "550e8400-e29b-41d4-a716-446655440000",
    email: "admin@example.com",
    displayName: "Admin",
    role: "ADMIN",
  },
  accessToken: "fixture-access-token",
  csrfToken: "fixture-csrf-token",
  expiresIn: 900,
  tokenType: "Bearer",
};
const a: MediaAssetData = {
  id: "550e8400-e29b-41d4-a716-446655440001",
  originalFilename: "office.png",
  kind: "IMAGE",
  status: "READY",
  mimeType: "image/png",
  sizeBytes: 100,
  expectedMimeType: "image/png",
  expectedSizeBytes: 100,
  checksumSha256: "a".repeat(64),
  width: 10,
  height: 10,
  title: null,
  altText: null,
  createdAt: date,
  updatedAt: date,
  uploadExpiresAt: date,
  variants: [],
};

let client: QueryClient;
function open() {
  render(
    <QueryClientProvider client={client}>
      <MediaLibrary />
    </QueryClientProvider>,
  );
}
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
beforeEach(() => {
  vi.resetAllMocks();
  // jsdom versions differ in dialog support. Supply only missing methods.
  if (!HTMLDialogElement.prototype.showModal)
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.setAttribute("open", "");
      },
    });
  if (!HTMLDialogElement.prototype.close)
    Object.defineProperty(HTMLDialogElement.prototype, "close", {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.removeAttribute("open");
      },
    });

  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  authStore.getState().acceptSession(authStore.getState().beginTransition(), login);
  vi.mocked(api.listMedia).mockResolvedValue({
    success: true,
    data: [a],
    meta: {
      pagination: {
        page: 1,
        limit: 12,
        total: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    },
  });
  vi.mocked(api.getMedia).mockResolvedValue({ success: true, data: a });
});
afterEach(() => {
  cleanup();
  client.clear();
  authStore.getState().clearSession(authStore.getState().generation);
});
describe("Media library UI", () => {
  it("does not fetch private assets for an editor", () => {
    authStore.getState().acceptSession(authStore.getState().beginTransition(), {
      ...login,
      user: { ...login.user, role: "EDITOR" },
    });
    open();
    expect(api.listMedia).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading")).toBeNull();
  });
  it("lists assets without requesting missing variants and opens details", async () => {
    open();
    await screen.findByText(a.originalFilename);
    expect(api.getPreview).not.toHaveBeenCalled();
    expect(button("Next").disabled).toBe(true);
    fireEvent.click(button("List view"));
    expect(button("Grid view")).toBeTruthy();
    fireEvent.click(button("Details"));
    await screen.findByRole("heading", { name: "Media details" });
    await waitFor(() => expect(api.getMedia).toHaveBeenCalledWith(a.id, expect.any(AbortSignal)));
    await screen.findByRole("button", { name: "Save metadata" });
    fireEvent.click(button("Close"));
    expect(screen.queryByRole("heading", { name: "Media details" })).toBeNull();
  });
  it("applies trimmed search and status filters", async () => {
    open();
    await screen.findByText(a.originalFilename);
    fireEvent.change(screen.getByRole("textbox", { name: "Search" }), {
      target: { value: " office " },
    });
    fireEvent.click(button("Search"));
    await waitFor(() =>
      expect(api.listMedia).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 1, search: "office" }),
        expect.any(AbortSignal),
      ),
    );
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "READY" } });
    await waitFor(() =>
      expect(api.listMedia).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 1, search: "office", status: "READY" }),
        expect.any(AbortSignal),
      ),
    );
  });
  it("shows list failure and allows explicit refresh", async () => {
    vi.mocked(api.listMedia).mockRejectedValueOnce(new Error("offline"));
    open();
    await screen.findByText("Unable to load media. Refresh to retry.");
    fireEvent.click(button("Refresh"));
    await screen.findByText(a.originalFilename);
    expect(api.listMedia).toHaveBeenCalledTimes(2);
  });
  it("reports an uncertain upload without automatic retry", async () => {
    vi.mocked(api.uploadMedia).mockRejectedValue(new Error("offline"));
    open();
    await screen.findByText(a.originalFilename);
    const file = new File(["fixture"], "fixture.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText("Drop an image here or choose a file"), {
      target: { files: [file] },
    });
    await screen.findByText(/Upload could not be confirmed/);
    expect(api.uploadMedia).toHaveBeenCalledTimes(1);
  });
});
