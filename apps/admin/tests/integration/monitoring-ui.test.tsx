// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoginData, MonitoringSnapshot } from "@corporate-web/contracts";
import { MonitoringPage } from "@/pages/monitoring/MonitoringPage";
import { authStore } from "@/stores/auth.store";
import * as api from "@/features/monitoring/services/monitoring.api";
vi.mock("@/features/monitoring/services/monitoring.api", () => ({ getMonitoring: vi.fn() }));
const login: LoginData = {
  user: {
    id: "550e8400-e29b-41d4-a716-446655440000",
    email: "admin@example.invalid",
    displayName: "Admin",
    role: "ADMIN",
  },
  accessToken: "fixture-token",
  csrfToken: "fixture-csrf",
  expiresIn: 900,
  tokenType: "Bearer",
};
const data: MonitoringSnapshot = {
  sampledAt: "2026-12-17T00:00:00.000Z",
  api: {
    uptimeSeconds: 1,
    rssBytes: 1,
    heapUsedBytes: 1,
    responses: 0,
    clientErrors: 0,
    serverErrors: 0,
  },
  database: true,
  redis: false,
  queues: (["system", "media", "publication", "email"] as const).map((name) => ({
    name,
    counts: null,
    workers: null,
  })),
  retainedFailures: null,
};
let client: QueryClient;
function mount() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MonitoringPage />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  vi.resetAllMocks();
  const generation = authStore.getState().beginTransition();
  authStore.getState().acceptSession(generation, login);
  vi.mocked(api.getMonitoring).mockResolvedValue({ success: true, data });
});
afterEach(() => {
  cleanup();
  client?.clear();
  authStore.getState().clearSession(authStore.getState().generation);
});
describe("Monitoring UI", () => {
  it("shows degraded data and refreshes", async () => {
    mount();
    await screen.findByText("API process counters");
    expect(screen.getAllByText("Unavailable").length).toBeGreaterThan(0);
    expect(screen.getByText("Operational failure counts unavailable.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(api.getMonitoring).toHaveBeenCalledTimes(2));
  });
  it("removes data after role downgrade", async () => {
    mount();
    await screen.findByText("API process counters");
    act(() => {
      authStore.getState().rotateSession(authStore.getState().generation, {
        ...login,
        user: { ...login.user, role: "AUTHOR" },
      });
    });
    expect(screen.queryByText("API process counters")).toBeNull();
  });
});
