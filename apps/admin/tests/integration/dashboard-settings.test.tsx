// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoginData, AuthSessionSummary } from "@corporate-web/contracts";
import { LiveDashboard } from "@/features/dashboard/components/LiveDashboard";
import { SettingsManager } from "@/features/settings/components/SettingsManager";
import * as dashboardApi from "@/features/dashboard/services/dashboard.api";
import * as settingsApi from "@/features/settings/services/settings.api";
import type { Setting } from "@/features/settings/schemas/settings.schema";
import { getCurrentUser } from "@/services/api/authenticated-api";
import { sessionService } from "@/features/auth/services/session.service";
import { ApiError } from "@/services/api/api-error";
import { authStore } from "@/stores/auth.store";
import { queryClient } from "@/lib/query-client";

vi.mock("@/features/dashboard/components/ApiHealthCard", () => ({
  ApiHealthCard: () => <p>Health card fixture</p>,
}));
vi.mock("@/features/dashboard/services/dashboard.api", () => ({
  getReadiness: vi.fn(),
  listSessions: vi.fn(),
  revokeSession: vi.fn(),
}));
vi.mock("@/features/settings/services/settings.api", () => ({
  listSettings: vi.fn(),
  createSetting: vi.fn(),
  updateSetting: vi.fn(),
  deleteSetting: vi.fn(),
}));
vi.mock("@/services/api/authenticated-api", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/features/auth/services/session.service", () => ({
  sessionService: { signOut: vi.fn() },
}));

const date = "2026-01-01T12:00:00.000Z";
const data: LoginData = {
  user: {
    id: "550e8400-e29b-41d4-a716-446655440000",
    email: "admin@example.com",
    displayName: "Fixture Admin",
    role: "ADMIN",
  },
  accessToken: "fixture-access-token",
  csrfToken: "fixture-csrf-token",
  expiresIn: 900,
  tokenType: "Bearer",
};
const current: AuthSessionSummary = {
  id: "550e8400-e29b-41d4-a716-446655440001",
  isCurrent: true,
  createdAt: date,
  lastUsedAt: date,
  expiresAt: date,
};
const other: AuthSessionSummary = {
  ...current,
  id: "550e8400-e29b-41d4-a716-446655440002",
  isCurrent: false,
};
const setting: Setting = {
  id: "550e8400-e29b-41d4-a716-446655440003",
  key: "verification.dashboard",
  value: true,
  group: "GENERAL",
  description: null,
  isPublic: false,
  createdAt: date,
  updatedAt: date,
};
function page<T>(items: T[], number = 1, total = items.length) {
  return {
    success: true as const,
    data: items,
    meta: {
      pagination: {
        page: number,
        limit: 10,
        total,
        totalPages: Math.ceil(total / 10),
        hasNextPage: number * 10 < total,
        hasPreviousPage: number > 1,
      },
    },
  };
}
function renderDashboard() {
  return render(
    <QueryClientProvider client={queryClient}>
      <LiveDashboard />
    </QueryClientProvider>,
  );
}
function renderSettings() {
  return render(
    <QueryClientProvider client={queryClient}>
      <SettingsManager />
    </QueryClientProvider>,
  );
}
function change(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
function submit() {
  fireEvent.submit(screen.getByRole("form", { name: "Setting form" }));
}
function httpError(status: number) {
  return new ApiError({
    kind: "http",
    status,
    code: "FIXTURE_ERROR",
    message: "Internal fixture detail",
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  queryClient.clear();
  const generation = authStore.getState().beginTransition();
  authStore.getState().acceptSession(generation, data);
  vi.mocked(getCurrentUser).mockResolvedValue(data.user);
  vi.mocked(dashboardApi.getReadiness).mockResolvedValue({
    success: true,
    data: { status: "ready" },
  });
  vi.mocked(dashboardApi.listSessions).mockResolvedValue(page([current, other]));
  vi.mocked(dashboardApi.revokeSession).mockResolvedValue(undefined);
  vi.mocked(sessionService.signOut).mockResolvedValue(undefined);
  vi.mocked(settingsApi.listSettings).mockResolvedValue(page([setting]));
  vi.mocked(settingsApi.createSetting).mockResolvedValue({ success: true, data: setting });
  vi.mocked(settingsApi.updateSetting).mockResolvedValue({
    success: true,
    data: { ...setting, value: false },
  });
  vi.mocked(settingsApi.deleteSetting).mockResolvedValue(undefined);
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  authStore.getState().clearSession(authStore.getState().generation);
  queryClient.clear();
  vi.restoreAllMocks();
});

describe("Dashboard integration", () => {
  it("renders readiness, user and current session without a revoke action", async () => {
    renderDashboard();
    await screen.findByText("Ready");
    await screen.findByText("Fixture Admin");
    await screen.findByText("Current session");
    expect(screen.getAllByRole("button", { name: "Revoke" })).toHaveLength(1);
  });
  it("does not claim readiness when the dependency check fails", async () => {
    vi.mocked(dashboardApi.getReadiness).mockRejectedValue(httpError(503));
    renderDashboard();
    await screen.findByText("Not ready or unavailable");
    expect(screen.queryByText("Ready")).toBeNull();
  });
  it("revokes only the selected other session and reloads the list", async () => {
    renderDashboard();
    const button = await screen.findByRole("button", { name: "Revoke" });
    vi.mocked(dashboardApi.listSessions).mockResolvedValue(page([current]));
    fireEvent.click(button);
    await waitFor(() => expect(dashboardApi.revokeSession).toHaveBeenCalledWith(other));
    await waitFor(() => expect(screen.queryByText("Other session")).toBeNull());
  });
  it("does not revoke when confirmation is cancelled", async () => {
    vi.mocked(window.confirm).mockReturnValue(false);
    renderDashboard();
    fireEvent.click(await screen.findByRole("button", { name: "Revoke" }));
    expect(dashboardApi.revokeSession).not.toHaveBeenCalled();
  });
  it("delegates global logout to the coordinator", async () => {
    renderDashboard();
    await screen.findByText("Current session");
    fireEvent.click(screen.getByRole("button", { name: "Sign out everywhere" }));
    await waitFor(() => expect(sessionService.signOut).toHaveBeenCalledWith(true));
  });
});

describe("Settings integration", () => {
  it("renders server settings and filters by group", async () => {
    renderSettings();
    await screen.findByText(setting.key);
    change("Filter by group", "SEO");
    await waitFor(() =>
      expect(settingsApi.listSettings).toHaveBeenCalledWith(1, "SEO", expect.any(AbortSignal)),
    );
  });
  it("creates a typed JSON setting and invalidates the list", async () => {
    renderSettings();
    await screen.findByText(setting.key);
    change("Key", "verification.new");
    change("Value (JSON)", '{"enabled":true}');
    submit();
    await waitFor(() =>
      expect(settingsApi.createSetting).toHaveBeenCalledWith({
        key: "verification.new",
        value: { enabled: true },
        group: "GENERAL",
        description: null,
      }),
    );
    await screen.findByText("Saved successfully.");
    await waitFor(() => expect(settingsApi.listSettings).toHaveBeenCalledTimes(2));
  });
  it("rejects invalid JSON before transport", async () => {
    renderSettings();
    await screen.findByText(setting.key);
    change("Key", "verification.new");
    change("Value (JSON)", "invalid-json");
    submit();
    await screen.findByText(/Enter valid JSON/);
    expect(settingsApi.createSetting).not.toHaveBeenCalled();
  });
  it("updates the existing key without sending server-managed fields", async () => {
    renderSettings();
    await screen.findByText(setting.key);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect((screen.getByLabelText("Key") as HTMLInputElement).readOnly).toBe(true);
    change("Value (JSON)", "false");
    submit();
    await waitFor(() =>
      expect(settingsApi.updateSetting).toHaveBeenCalledWith(setting.key, {
        value: false,
        group: "GENERAL",
        description: null,
      }),
    );
    await screen.findByText("Saved successfully.");
  });
  it("deletes a confirmed setting and reloads the list", async () => {
    renderSettings();
    await screen.findByText(setting.key);
    vi.mocked(settingsApi.listSettings).mockResolvedValue(page([]));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(settingsApi.deleteSetting).toHaveBeenCalledWith(setting.key));
    await screen.findByText("No settings found.");
  });
  it("shows a duplicate-key error without retrying the mutation", async () => {
    vi.mocked(settingsApi.createSetting).mockRejectedValue(httpError(409));
    renderSettings();
    await screen.findByText(setting.key);
    change("Key", setting.key);
    submit();
    await screen.findByText("A setting with this key already exists.");
    expect(settingsApi.createSetting).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Internal fixture detail")).toBeNull();
  });
  it("hides write controls when the list request is forbidden", async () => {
    vi.mocked(settingsApi.listSettings).mockRejectedValue(httpError(403));
    renderSettings();
    await screen.findByText(/Unable to load settings/);
    expect(screen.queryByRole("form", { name: "Setting form" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  });
  it("loads the next page using the scoped query", async () => {
    vi.mocked(settingsApi.listSettings).mockResolvedValue(page([setting], 1, 11));
    renderSettings();
    await screen.findByText(setting.key);
    vi.mocked(settingsApi.listSettings).mockResolvedValue(page([setting], 2, 11));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() =>
      expect(settingsApi.listSettings).toHaveBeenCalledWith(2, "", expect.any(AbortSignal)),
    );
    await screen.findByText("Page 2");
    expect(
      within(screen.getByRole("form", { name: "Setting form" })).getByRole("button", {
        name: "Create setting",
      }),
    ).toBeTruthy();
  });
});
