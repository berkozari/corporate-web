// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LoginForm } from "@/features/auth/components/LoginForm";
import { ApiError } from "@/services/api/api-error";

afterEach(cleanup);

function fillForm() {
  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value: "admin@example.com" },
  });

  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "fixture-password" },
  });
}

describe("Login form", () => {
  it("renders accessible login fields", () => {
    render(<LoginForm onLogin={vi.fn()} />);

    expect(screen.getByLabelText("Email address")).toBeTruthy();
    expect(screen.getByLabelText("Password")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeTruthy();
  });

  it("rejects an empty form without calling the service", async () => {
    const onLogin = vi.fn();

    render(<LoginForm onLogin={onLogin} />);

    fireEvent.submit(screen.getByRole("form", { name: "Sign in" }));

    await screen.findByText("Password is required.");

    expect(onLogin).not.toHaveBeenCalled();
  });

  it("submits valid credentials and prevents duplicate submissions", async () => {
    let complete = () => {};

    const onLogin = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          complete = resolve;
        }),
    );

    render(<LoginForm onLogin={onLogin} />);

    fillForm();

    const form = screen.getByRole("form", { name: "Sign in" });

    fireEvent.submit(form);

    const button = await screen.findByRole("button", {
      name: "Signing in...",
    });

    expect(button.hasAttribute("disabled")).toBe(true);

    fireEvent.submit(form);

    await waitFor(() => {
      expect(onLogin).toHaveBeenCalledTimes(1);
    });

    expect(onLogin).toHaveBeenCalledWith({
      email: "admin@example.com",
      password: "fixture-password",
    });

    await act(async () => {
      complete();
    });

    await screen.findByRole("button", { name: "Sign in" });

    expect(onLogin).toHaveBeenCalledTimes(1);
  });

  it("shows a generic error without leaking server details", async () => {
    const onLogin = vi.fn().mockRejectedValue(
      new ApiError({
        kind: "http",
        status: 401,
        code: "UNAUTHORIZED",
        message: "Sensitive internal detail",
      }),
    );

    render(<LoginForm onLogin={onLogin} />);

    fillForm();

    fireEvent.submit(screen.getByRole("form", { name: "Sign in" }));

    const alert = await screen.findByRole("alert");

    expect(alert.textContent).toBe("Invalid email or password.");
    expect(screen.queryByText("Sensitive internal detail")).toBeNull();
  });
});
