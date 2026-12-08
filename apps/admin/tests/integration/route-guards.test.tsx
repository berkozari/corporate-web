// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";
import type { LoginData } from "@corporate-web/contracts";

import { GuestOnly, RequireAuth, RequirePermission } from "@/app/router/guards";
import { authStore } from "@/stores/auth.store";
import { permissions } from "@/features/auth/utils/permissions";

const data: LoginData = {
  user: {
    id: "550e8400-e29b-41d4-a716-446655440000",
    email: "admin@example.com",
    displayName: "Test User",
    role: "ADMIN",
  },
  accessToken: "fixture-access-token",
  csrfToken: "fixture-csrf-token",
  expiresIn: 900,
  tokenType: "Bearer",
};

function authenticate(role: LoginData["user"]["role"] = "ADMIN") {
  const generation = authStore.getState().beginTransition();

  authStore.getState().acceptSession(generation, {
    ...data,
    user: { ...data.user, role },
  });
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/login"
          element={
            <GuestOnly>
              <h1>Login screen</h1>
            </GuestOnly>
          }
        />

        <Route
          path="/"
          element={
            <RequireAuth>
              <Outlet />
            </RequireAuth>
          }
        >
          <Route index element={<h1>Dashboard</h1>} />

          <Route
            path="settings"
            element={
              <RequirePermission permissions={[permissions.settings.read]}>
                <h1>Protected settings</h1>
              </RequirePermission>
            }
          />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  authStore.setState({
    status: "anonymous",
    session: null,
    generation: 0,
  });
});

afterEach(() => {
  cleanup();
  authStore.getState().clearSession(authStore.getState().generation);
});

describe("Protected routes", () => {
  it("redirects anonymous dashboard requests to login", async () => {
    renderAt("/");

    await screen.findByText("Login screen");

    expect(screen.queryByText("Dashboard")).toBeNull();
  });

  it("protects direct settings navigation", async () => {
    renderAt("/settings");

    await screen.findByText("Login screen");

    expect(screen.queryByText("Protected settings")).toBeNull();
  });

  it("redirects authenticated guests to the dashboard", async () => {
    authenticate();

    renderAt("/login?next=https://example.com");

    await screen.findByText("Dashboard");

    expect(screen.queryByText("Login screen")).toBeNull();
  });

  it("hides protected content while authentication is pending", () => {
    authStore.getState().beginTransition();

    renderAt("/");

    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.queryByText("Dashboard")).toBeNull();
  });

  it("preserves the guest screen during login transitions", () => {
    renderAt("/login");

    act(() => {
      authStore.getState().beginTransition();
    });

    expect(screen.getByText("Login screen")).toBeTruthy();
  });

  it("shows recovery instead of private content when unavailable", () => {
    authStore.getState().clearSession(authStore.getState().generation, "unavailable");

    renderAt("/");

    expect(screen.getByText("Session verification unavailable")).toBeTruthy();

    expect(screen.queryByText("Dashboard")).toBeNull();
  });

  it("allows ADMIN to access settings", () => {
    authenticate("ADMIN");
    renderAt("/settings");

    expect(screen.getByText("Protected settings")).toBeTruthy();
  });

  it.each(["EDITOR", "AUTHOR"] as const)("denies settings access for %s", (role) => {
    authenticate(role);
    renderAt("/settings");

    expect(screen.getByText("Access denied")).toBeTruthy();
    expect(screen.queryByText("Protected settings")).toBeNull();
  });

  it("updates permissions after a role downgrade", () => {
    authenticate("ADMIN");
    renderAt("/settings");

    act(() => {
      authStore.getState().rotateSession(authStore.getState().generation, {
        ...data,
        user: { ...data.user, role: "AUTHOR" },
      });
    });

    expect(screen.getByText("Access denied")).toBeTruthy();
    expect(screen.queryByText("Protected settings")).toBeNull();
  });

  it("removes protected content after logout", async () => {
    authenticate();
    renderAt("/");

    act(() => {
      authStore.getState().clearSession(authStore.getState().generation);
    });

    await screen.findByText("Login screen");

    expect(screen.queryByText("Dashboard")).toBeNull();
  });

  it("fails closed when authenticated state has no session", async () => {
    authStore.setState({
      status: "authenticated",
      session: null,
    });

    renderAt("/");

    await screen.findByText("Login screen");

    expect(screen.queryByText("Dashboard")).toBeNull();
  });
});
