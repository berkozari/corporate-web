// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuditLog, LoginData } from "@corporate-web/contracts";
import { AuditLogsPage } from "@/pages/audit/AuditLogsPage";
import { authStore } from "@/stores/auth.store";
import * as api from "@/features/audit/services/audit.api";
vi.mock("@/features/audit/services/audit.api", () => ({ listAuditLogs: vi.fn() }));
const id = "550e8400-e29b-41d4-a716-446655440000";
const login: LoginData = {
  user: { id, email: "admin@example.invalid", displayName: "Admin", role: "ADMIN" },
  accessToken: "fixture-token",
  csrfToken: "fixture-csrf",
  expiresIn: 900,
  tokenType: "Bearer",
};
const row: AuditLog = {
  id,
  requestId: id,
  actorId: id,
  actorRole: "ADMIN",
  permissions: ["pages:update"],
  method: "PATCH",
  routePattern: "/admin/pages/:id",
  resourceId: id,
  statusCode: 200,
  occurredAt: "2026-12-17T09:00:00.000Z",
};
const clients: QueryClient[] = [];
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  return render(
    <QueryClientProvider client={client}>
      <AuditLogsPage />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  vi.resetAllMocks();
  const generation = authStore.getState().beginTransition();
  authStore.getState().acceptSession(generation, login);
  vi.mocked(api.listAuditLogs).mockResolvedValue({
    success: true,
    data: [row],
    meta: {
      pagination: {
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    },
  });
});
afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) client.clear();
  authStore.getState().clearSession(authStore.getState().generation);
});
describe("Audit logs UI", () => {
  it("shows read-only details and submits validated filters", async () => {
    mount();
    await screen.findByRole("button", { name: "View" });
    fireEvent.click(screen.getByRole("button", { name: "View" }));
    const details = screen.getByRole("region", { name: "Audit record details" });
    expect(within(details).getByText("/admin/pages/:id")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /delete|edit/i })).toBeNull();
    fireEvent.change(screen.getByLabelText("Permission"), { target: { value: "pages:update" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    await waitFor(() =>
      expect(api.listAuditLogs).toHaveBeenCalledWith(
        1,
        { actorId: "", requestId: "", method: "", permission: "pages:update" },
        expect.anything(),
      ),
    );
  });
  it("does not send invalid filters", async () => {
    mount();
    await screen.findByRole("button", { name: "View" });
    fireEvent.change(screen.getByLabelText("Actor ID"), { target: { value: "invalid" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    expect(screen.getByRole("alert").textContent).toContain("Invalid filter");
    expect(api.listAuditLogs).toHaveBeenCalledOnce();
  });
  it("removes audit data when the role is downgraded", async () => {
    mount();
    await screen.findByRole("button", { name: "View" });
    act(() => {
      authStore.getState().rotateSession(authStore.getState().generation, {
        ...login,
        user: { ...login.user, role: "AUTHOR" },
      });
    });
    expect(screen.queryByRole("heading", { name: "Audit Logs" })).toBeNull();
  });
});
