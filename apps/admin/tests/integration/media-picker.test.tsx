// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoginData, MediaAssetData } from "@corporate-web/contracts";
import { MediaPicker } from "@/features/media/components/MediaPicker";
import * as api from "@/features/media/services/media.api";
import { authStore } from "@/stores/auth.store";

vi.mock("@/features/media/services/media.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/media/services/media.api")>()),
  listMedia: vi.fn(),
  getMedia: vi.fn(),
  getPreview: vi.fn(),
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
const b: MediaAssetData = {
  ...a,
  id: "550e8400-e29b-41d4-a716-446655440002",
  originalFilename: "team.png",
};
let client: QueryClient;
function picker(multiple = false) {
  const onSelect = vi.fn();
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <MediaPicker multiple={multiple} onSelect={onSelect} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onSelect, onClose };
}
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
    data: [a, b],
    meta: {
      pagination: {
        page: 1,
        limit: 12,
        total: 2,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    },
  });
  vi.mocked(api.getMedia).mockImplementation(async (id) => ({
    success: true,
    data: id === a.id ? a : b,
  }));
});
afterEach(() => {
  cleanup();
  client.clear();
  authStore.getState().clearSession(authStore.getState().generation);
});
describe("Reusable media picker", () => {
  it("single selection replaces the previous ID", async () => {
    const callbacks = picker();
    fireEvent.click(await screen.findByRole("button", { name: "office.png" }));
    fireEvent.click(screen.getByRole("button", { name: "team.png" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm selection" }));
    await waitFor(() => expect(callbacks.onSelect).toHaveBeenCalledWith([b.id]));
    expect(callbacks.onClose).toHaveBeenCalledTimes(1);
  });
  it("multiple selection returns only revalidated IDs", async () => {
    const callbacks = picker(true);
    fireEvent.click(await screen.findByRole("button", { name: "office.png" }));
    fireEvent.click(screen.getByRole("button", { name: "team.png" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm selection" }));
    await waitFor(() => expect(callbacks.onSelect).toHaveBeenCalledWith([a.id, b.id]));
    expect(api.getMedia).toHaveBeenCalledTimes(2);
  });
  it("rejects an asset that is no longer READY", async () => {
    vi.mocked(api.getMedia).mockResolvedValue({ success: true, data: { ...a, status: "FAILED" } });
    const callbacks = picker();
    fireEvent.click(await screen.findByRole("button", { name: "office.png" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm selection" }));
    await screen.findByRole("alert");
    expect(callbacks.onSelect).not.toHaveBeenCalled();
    expect(callbacks.onClose).not.toHaveBeenCalled();
  });
  it("does not expose the picker to an EDITOR", () => {
    authStore.getState().acceptSession(authStore.getState().beginTransition(), {
      ...login,
      user: { ...login.user, role: "EDITOR" },
    });
    picker();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.listMedia).not.toHaveBeenCalled();
  });
});
