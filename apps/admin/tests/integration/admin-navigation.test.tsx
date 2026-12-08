// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import type { LoginData } from "@corporate-web/contracts";

import { AdminSidebar } from "@/components/layout/AdminSidebar";
import { AdminHeader } from "@/components/layout/AdminHeader";
import { AdminBreadcrumb } from "@/components/layout/AdminBreadcrumb";
import { AdminUserMenu } from "@/components/layout/AdminUserMenu";
import { authStore } from "@/stores/auth.store";
import { sessionService } from "@/features/auth/services/session.service";

vi.mock("@/features/auth/services/session.service", () => ({
  sessionService: {
    signOut: vi.fn(),
  },
}));

const data: LoginData = {
  user: {
    id: "550e8400-e29b-41d4-a716-446655440000",
    email: "admin@example.com",
    displayName: "Test Admin",
    role: "ADMIN",
  },
  accessToken: "fixture-access-token",
  csrfToken: "fixture-csrf-token",
  expiresIn: 900,
  tokenType: "Bearer",
};

beforeEach(() => {
  vi.resetAllMocks();

  const generation = authStore.getState().beginTransition();
  authStore.getState().acceptSession(generation, data);
});

afterEach(() => {
  cleanup();

  authStore.getState().clearSession(authStore.getState().generation);
});

describe("Admin navigation integration", () => {
  it("highlights the active settings route", () => {
    render(
      <MemoryRouter initialEntries={["/settings"]}>
        <AdminSidebar />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "Settings" }).getAttribute("aria-current")).toBe(
      "page",
    );

    expect(screen.getByRole("link", { name: "Dashboard" }).getAttribute("aria-current")).toBeNull();
  });

  it("removes restricted links after a role downgrade", () => {
    render(
      <MemoryRouter>
        <AdminSidebar />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "Settings" })).toBeTruthy();

    act(() => {
      authStore.getState().rotateSession(authStore.getState().generation, {
        ...data,
        user: { ...data.user, role: "AUTHOR" },
      });
    });

    expect(screen.queryByRole("link", { name: "Settings" })).toBeNull();
  });

  it("displays the current breadcrumb", () => {
    render(
      <MemoryRouter initialEntries={["/settings"]}>
        <AdminBreadcrumb />
      </MemoryRouter>,
    );

    const breadcrumb = screen.getByRole("navigation", {
      name: "Breadcrumb",
    });

    expect(within(breadcrumb).getByText("Settings")).toBeTruthy();
  });

  it("closes mobile navigation after selecting a route", async () => {
    render(
      <MemoryRouter>
        <AdminHeader />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));

    const dialog = await screen.findByRole("dialog");

    fireEvent.click(within(dialog).getByRole("link", { name: "Settings" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("shows account details and delegates logout", async () => {
    vi.mocked(sessionService.signOut).mockResolvedValue(undefined);

    render(<AdminUserMenu />);

    fireEvent.keyDown(screen.getByRole("button", { name: "Account menu" }), { key: "ArrowDown" });

    const menu = await screen.findByRole("menu");

    expect(within(menu).getByText("admin@example.com")).toBeTruthy();

    fireEvent.click(within(menu).getByRole("menuitem", { name: "Sign out" }));

    await waitFor(() => {
      expect(sessionService.signOut).toHaveBeenCalledTimes(1);
    });
  });

  it("reports unconfirmed logout safely", async () => {
    vi.mocked(sessionService.signOut).mockRejectedValue(new Error("Private backend information"));

    render(<AdminUserMenu />);

    fireEvent.keyDown(screen.getByRole("button", { name: "Account menu" }), { key: "ArrowDown" });

    fireEvent.click(await screen.findByRole("menuitem", { name: "Sign out" }));

    const alert = await screen.findByRole("alert");

    expect(alert.textContent).toContain("Sign-out could not be confirmed");

    expect(screen.queryByText("Private backend information")).toBeNull();
  });
});
