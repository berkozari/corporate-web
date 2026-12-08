import { AxiosHeaders } from "axios";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { LoginData } from "@corporate-web/contracts";

import { createApiClient } from "@/services/api/api-client";
import { createAuthenticatedRequest } from "@/services/api/authenticated-api";
import { createAuthApi } from "@/features/auth/services/auth.api";
import { createAuthStore } from "@/stores/auth.store";

const csrfToken = "a".repeat(43) + ".2000000000." + "b".repeat(64);

const data: LoginData = {
  user: {
    id: "550e8400-e29b-41d4-a716-446655440000",
    email: "admin@example.com",
    displayName: "Test Admin",
    role: "ADMIN",
  },
  accessToken: "fixture-access-token",
  csrfToken,
  expiresIn: 900,
  tokenType: "Bearer",
};

function authenticatedStore() {
  const store = createAuthStore();
  const generation = store.getState().beginTransition();
  store.getState().acceptSession(generation, data);
  return store;
}

describe("Authentication API", () => {
  it("fetches a session CSRF token without bearer credentials", async () => {
    const client = createApiClient(async (config) => {
      expect(config.url).toBe("/auth/csrf");
      expect(config.params).toEqual({ purpose: "session" });
      expect(config.headers.get("X-CSRF-Token")).toBe("fetch");
      expect(config.headers.has("Authorization")).toBe(false);

      return {
        config,
        status: 200,
        statusText: "OK",
        headers: new AxiosHeaders(),
        data: { success: true, data: { csrfToken } },
      };
    });

    await expect(createAuthApi(client).getCsrfToken("session")).resolves.toBe(csrfToken);
  });

  it("submits login credentials with the CSRF header", async () => {
    const client = createApiClient(async (config) => {
      expect(config.url).toBe("/auth/login");
      expect(config.method).toBe("post");
      expect(config.headers.get("X-CSRF-Token")).toBe(csrfToken);
      expect(config.headers.has("Authorization")).toBe(false);

      return {
        config,
        status: 200,
        statusText: "OK",
        headers: new AxiosHeaders(),
        data: { success: true, data },
      };
    });

    await expect(
      createAuthApi(client).login(
        { email: data.user.email, password: "fixture-password" },
        csrfToken,
      ),
    ).resolves.toEqual(data);
  });

  it("refreshes without exposing the refresh credential", async () => {
    const client = createApiClient(async (config) => {
      expect(config.url).toBe("/auth/refresh");
      expect(config.data).toBeUndefined();
      expect(config.headers.get("X-CSRF-Token")).toBe(csrfToken);

      return {
        config,
        status: 200,
        statusText: "OK",
        headers: new AxiosHeaders(),
        data: { success: true, data },
      };
    });

    await expect(createAuthApi(client).refresh(csrfToken)).resolves.toEqual(data);
  });

  it("supports logout-all with bearer and CSRF headers", async () => {
    const client = createApiClient(async (config) => {
      expect(config.url).toBe("/auth/logout-all");
      expect(config.headers.get("Authorization")).toBe("Bearer " + data.accessToken);
      expect(config.headers.get("X-CSRF-Token")).toBe(csrfToken);

      return {
        config,
        status: 204,
        statusText: "No Content",
        headers: new AxiosHeaders(),
        data: "",
      };
    });

    await expect(
      createAuthApi(client).logoutAll(data.accessToken, csrfToken),
    ).resolves.toBeUndefined();
  });
});

describe("Authenticated requests", () => {
  it("injects the current access token", async () => {
    const client = createApiClient(async (config) => {
      expect(config.headers.get("Authorization")).toBe("Bearer " + data.accessToken);

      return {
        config,
        status: 200,
        statusText: "OK",
        headers: new AxiosHeaders(),
        data: "ok",
      };
    });

    const request = createAuthenticatedRequest(client, authenticatedStore());

    await expect(request("/users/me", z.string())).resolves.toBe("ok");
  });

  it("rejects unauthenticated requests before transport", async () => {
    const adapter = vi.fn();
    const client = createApiClient(adapter);
    const request = createAuthenticatedRequest(client, createAuthStore());

    await expect(request("/users/me", z.string())).rejects.toMatchObject({
      code: "AUTHENTICATION_REQUIRED",
    });

    expect(adapter).not.toHaveBeenCalled();
  });

  it("rejects responses that arrive after logout", async () => {
    const store = authenticatedStore();

    const client = createApiClient(async (config) => {
      store.getState().clearSession(store.getState().generation);

      return {
        config,
        status: 200,
        statusText: "OK",
        headers: new AxiosHeaders(),
        data: "private-data",
      };
    });

    const request = createAuthenticatedRequest(client, store);

    await expect(request("/users/me", z.string())).rejects.toMatchObject({
      kind: "cancelled",
      code: "AUTH_STATE_CHANGED",
    });
  });
});
