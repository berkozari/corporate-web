import { describe, expect, it } from "vitest";
import type { LoginData } from "@corporate-web/contracts";

import { createAuthStore } from "@/stores/auth.store";
import { createAdminQueryClient } from "@/lib/query-client";
import { queryKeys } from "@/lib/query-keys";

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

function authenticatedStore() {
  const store = createAuthStore();
  const generation = store.getState().beginTransition();

  store.getState().acceptSession(generation, data);

  return store;
}

describe("Authentication store", () => {
  it("starts without credentials", () => {
    const store = createAuthStore();

    expect(store.getState()).toMatchObject({
      status: "idle",
      session: null,
      generation: 0,
    });
  });

  it("accepts a valid authentication transition", () => {
    const store = authenticatedStore();

    expect(store.getState()).toMatchObject({
      status: "authenticated",
      session: {
        user: data.user,
        accessToken: data.accessToken,
        csrfToken: data.csrfToken,
      },
    });
  });

  it("calculates the access token expiry", () => {
    const store = createAuthStore();
    const generation = store.getState().beginTransition();

    store.getState().acceptSession(generation, data, 1000);

    expect(store.getState().session?.expiresAt).toBe(901000);
  });

  it("rejects results from an obsolete transition", () => {
    const store = createAuthStore();
    const first = store.getState().beginTransition();
    store.getState().beginTransition();

    expect(store.getState().acceptSession(first, data)).toBe(false);
    expect(store.getState().session).toBeNull();
  });

  it("rotates credentials without changing the session scope", () => {
    const store = authenticatedStore();
    const before = store.getState();

    expect(
      store.getState().rotateSession(before.generation, {
        ...data,
        accessToken: "rotated-access-token",
      }),
    ).toBe(true);

    expect(store.getState().session?.scopeId).toBe(before.session?.scopeId);
    expect(store.getState().session?.accessToken).toBe("rotated-access-token");
  });

  it("rejects rotation for another user", () => {
    const store = authenticatedStore();

    expect(
      store.getState().rotateSession(store.getState().generation, {
        ...data,
        user: {
          ...data.user,
          id: "550e8400-e29b-41d4-a716-446655440001",
        },
      }),
    ).toBe(false);
  });

  it("does not restore credentials after logout", () => {
    const store = authenticatedStore();
    const generation = store.getState().generation;

    store.getState().clearSession(generation);

    expect(store.getState().rotateSession(generation, data)).toBe(false);
    expect(store.getState().session).toBeNull();
    expect(store.getState().status).toBe("anonymous");
  });

  it("distinguishes transient failures from anonymous sessions", () => {
    const store = createAuthStore();
    const generation = store.getState().beginTransition();

    store.getState().clearSession(generation, "unavailable");

    expect(store.getState().status).toBe("unavailable");
    expect(store.getState().session).toBeNull();
  });

  it("clears private cache at authentication boundaries", () => {
    const client = createAdminQueryClient();
    const store = createAuthStore(() => client.clear());

    try {
      const generation = store.getState().beginTransition();
      store.getState().acceptSession(generation, data);

      const key = queryKeys.session.scope("test");
      client.setQueryData(key, "private-data");

      store.getState().clearSession(store.getState().generation);

      expect(client.getQueryData(key)).toBeUndefined();
    } finally {
      client.clear();
    }
  });

  it("changes the cache scope and clears data on role change", () => {
    const client = createAdminQueryClient();
    const store = createAuthStore(() => client.clear());

    try {
      const generation = store.getState().beginTransition();
      store.getState().acceptSession(generation, data);

      const before = store.getState();
      const key = queryKeys.session.scope(before.session!.scopeId);

      client.setQueryData(key, "admin-only-data");

      store.getState().rotateSession(before.generation, {
        ...data,
        user: { ...data.user, role: "AUTHOR" },
      });

      expect(store.getState().session?.scopeId).not.toBe(before.session?.scopeId);
      expect(client.getQueryData(key)).toBeUndefined();
    } finally {
      client.clear();
    }
  });
});
