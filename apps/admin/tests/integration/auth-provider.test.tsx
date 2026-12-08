// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/app/providers/AuthProvider";
import { authStore } from "@/stores/auth.store";
import { sessionService } from "@/features/auth/services/session.service";
import { AUTH_BOUNDARY_KEY } from "@/features/auth/services/auth-coordination";

vi.mock("@/features/auth/services/session.service", () => ({
  sessionService: { bootstrap: vi.fn(), refreshSession: vi.fn(), observeBoundary: vi.fn() },
}));
beforeEach(() => {
  vi.resetAllMocks();
  authStore.setState({ status: "idle", session: null });
});
afterEach(() => {
  cleanup();
  authStore.getState().clearSession(authStore.getState().generation);
});
function mount() {
  return render(
    <AuthProvider>
      <h1>Application routes</h1>
    </AuthProvider>,
  );
}

describe("AuthProvider integration", () => {
  it("does not mount routes before bootstrap settles", async () => {
    let finish!: () => void;
    vi.mocked(sessionService.bootstrap).mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    mount();
    expect(screen.queryByText("Application routes")).toBeNull();
    expect(screen.getByText("Checking your session...")).toBeTruthy();
    await act(async () => {
      finish();
    });
    await screen.findByText("Application routes");
  });
  it("allows explicit session recovery after a startup failure", async () => {
    vi.mocked(sessionService.bootstrap).mockRejectedValue(new Error("Unavailable"));
    vi.mocked(sessionService.refreshSession).mockResolvedValue(undefined);
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Retry session check" }));
    await screen.findByText("Application routes");
    expect(sessionService.refreshSession).toHaveBeenCalledTimes(1);
  });
  it("observes cross-tab changes and removes the listener on unmount", async () => {
    vi.mocked(sessionService.bootstrap).mockResolvedValue(undefined);
    const view = mount();
    await screen.findByText("Application routes");
    act(() => window.dispatchEvent(new StorageEvent("storage", { key: AUTH_BOUNDARY_KEY })));
    await waitFor(() => expect(sessionService.observeBoundary).toHaveBeenCalledTimes(1));
    view.unmount();
    window.dispatchEvent(new StorageEvent("storage", { key: AUTH_BOUNDARY_KEY }));
    expect(sessionService.observeBoundary).toHaveBeenCalledTimes(1);
  });
});
