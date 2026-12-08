import { describe, expect, it, vi } from "vitest";
import type { LoginData } from "@corporate-web/contracts";

import { loginSchema } from "@/features/auth/schemas/login.schema";
import { createLoginAction } from "@/features/auth/services/login.service";
import { createAuthStore } from "@/stores/auth.store";
import { ApiError } from "@/services/api/api-error";

const credentials = {
  email: "admin@example.com",
  password: "fixture-password",
};

const data: LoginData = {
  user: {
    id: "550e8400-e29b-41d4-a716-446655440000",
    email: credentials.email,
    displayName: "Test Admin",
    role: "ADMIN",
  },
  accessToken: "fixture-access-token",
  csrfToken: "fixture-session-csrf",
  expiresIn: 900,
  tokenType: "Bearer",
};

function setup() {
  const store = createAuthStore();
  const api = {
    getCsrfToken: vi.fn(async () => "pre-session-csrf"),
    login: vi.fn(async () => data),
  };

  return {
    store,
    api,
    signIn: createLoginAction(api, store),
  };
}

describe("Login validation", () => {
  it("normalizes email without changing the password", () => {
    expect(
      loginSchema.parse({
        email: " ADMIN@example.com ",
        password: " Password ",
      }),
    ).toEqual({
      email: "admin@example.com",
      password: " Password ",
    });
  });

  it("rejects an invalid email", () => {
    expect(
      loginSchema.safeParse({
        ...credentials,
        email: "invalid",
      }).success,
    ).toBe(false);
  });

  it("rejects an empty password", () => {
    expect(
      loginSchema.safeParse({
        ...credentials,
        password: "",
      }).success,
    ).toBe(false);
  });
});

describe("Login orchestration", () => {
  it("fetches CSRF before login and accepts the session", async () => {
    const { signIn, api, store } = setup();

    await signIn(credentials);

    expect(api.getCsrfToken).toHaveBeenCalledWith("login");
    expect(api.login).toHaveBeenCalledWith(credentials, "pre-session-csrf");
    expect(store.getState().status).toBe("authenticated");
    expect(store.getState().session?.accessToken).toBe(data.accessToken);
  });

  it("does not call login when CSRF fetching fails", async () => {
    const { signIn, api, store } = setup();

    api.getCsrfToken.mockRejectedValueOnce(
      new ApiError({
        kind: "network",
        code: "NETWORK_ERROR",
        message: "Network error",
      }),
    );

    await expect(signIn(credentials)).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });

    expect(api.login).not.toHaveBeenCalled();
    expect(store.getState().status).toBe("unavailable");
    expect(store.getState().session).toBeNull();
  });

  it("keeps invalid credentials anonymous", async () => {
    const { signIn, api, store } = setup();

    api.login.mockRejectedValueOnce(
      new ApiError({
        kind: "http",
        code: "UNAUTHORIZED",
        status: 401,
        message: "Invalid credentials",
      }),
    );

    await expect(signIn(credentials)).rejects.toMatchObject({
      status: 401,
    });

    expect(store.getState().status).toBe("anonymous");
    expect(store.getState().session).toBeNull();
  });

  it("prevents concurrent login operations", async () => {
    const { signIn, api } = setup();

    const first = signIn(credentials);

    await expect(signIn(credentials)).rejects.toMatchObject({
      code: "AUTH_TRANSITION_BLOCKED",
    });

    await first;

    expect(api.getCsrfToken).toHaveBeenCalledTimes(1);
    expect(api.login).toHaveBeenCalledTimes(1);
  });

  it("rejects obsolete authentication transitions", async () => {
    const { signIn, api, store } = setup();

    const operation = signIn(credentials);

    store.getState().clearSession(store.getState().generation);

    await expect(operation).rejects.toMatchObject({
      code: "AUTH_STATE_CHANGED",
    });

    expect(api.login).not.toHaveBeenCalled();
    expect(store.getState().session).toBeNull();
  });
});
