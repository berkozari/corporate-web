// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoginData, AnalyticsReport } from "@corporate-web/contracts";
import { AnalyticsPage } from "@/pages/analytics/AnalyticsPage";
import { authStore } from "@/stores/auth.store";
import * as api from "@/features/analytics/services/analytics-report.api";
vi.mock("@/features/analytics/services/analytics-report.api", () => ({
  getAnalyticsReport: vi.fn(),
}));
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
const data: AnalyticsReport = {
  from: "2026-12-15",
  to: "2026-12-17",
  locale: null,
  telemetry: { pageViews: 4, contactEvents: 1, applicationEvents: 0 },
  retainedSubmissions: { contacts: 7, applications: 2 },
  daily: [{ day: "2026-12-15", pageViews: 4, contactEvents: 1, applicationEvents: 0 }],
  locales: [{ locale: "en", views: 4 }],
  categories: [{ category: "HOME", views: 4 }],
  referrers: [{ referrer: "DIRECT", views: 4 }],
  topContent: [],
};
let client: QueryClient;
function mount() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AnalyticsPage />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  vi.resetAllMocks();
  const generation = authStore.getState().beginTransition();
  authStore.getState().acceptSession(generation, login);
  vi.mocked(api.getAnalyticsReport).mockResolvedValue({ success: true, data });
});
afterEach(() => {
  cleanup();
  client?.clear();
  authStore.getState().clearSession(authStore.getState().generation);
});
describe("Analytics UI", () => {
  it("shows separate operational and telemetry cards and applies filters", async () => {
    mount();
    await screen.findByText("Page views (consented)");
    expect(screen.getByText("Retained contact submissions")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("From (UTC)"), { target: { value: "2026-12-15" } });
    fireEvent.change(screen.getByLabelText("To (UTC)"), { target: { value: "2026-12-17" } });
    fireEvent.change(screen.getByLabelText("Locale"), { target: { value: "tr" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    await waitFor(() =>
      expect(api.getAnalyticsReport).toHaveBeenCalledWith(
        { from: "2026-12-15", to: "2026-12-17", locale: "tr" },
        expect.anything(),
      ),
    );
  });
  it("rejects excessive date ranges", async () => {
    mount();
    await screen.findByText("Page views (consented)");
    fireEvent.change(screen.getByLabelText("From (UTC)"), { target: { value: "2025-01-01" } });
    fireEvent.change(screen.getByLabelText("To (UTC)"), { target: { value: "2026-12-17" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    expect(screen.getByRole("alert").textContent).toContain("1 to 90 days");
    expect(api.getAnalyticsReport).toHaveBeenCalledOnce();
  });
  it("removes data on role downgrade", async () => {
    mount();
    await screen.findByText("Page views (consented)");
    act(() => {
      authStore.getState().rotateSession(authStore.getState().generation, {
        ...login,
        user: { ...login.user, role: "AUTHOR" },
      });
    });
    expect(screen.queryByText("Page views (consented)")).toBeNull();
  });
});
