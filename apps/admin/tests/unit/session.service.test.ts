import { describe, expect, it, vi } from "vitest";
import type { LoginData } from "@corporate-web/contracts";

import { createAuthStore } from "@/stores/auth.store";
import { ApiError } from "@/services/api/api-error";
import { createSessionService } from "@/features/auth/services/session.service";
import { browserAuthPlatform, type AuthPlatform } from "@/features/auth/services/auth-coordination";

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

function createPlatform(): AuthPlatform {
  let tail = Promise.resolve();
  let boundary: string | null = null;
  let sequence = 0;

  return {
    exclusive<T>(work: () => Promise<T>): Promise<T> {
      const result = tail.then(work);

      tail = result.then(
        () => undefined,
        () => undefined,
      );

      return result;
    },

    readBoundary: () => boundary,

    advanceBoundary: () => {
      boundary = String(++sequence);
      return boundary;
    },
  };
}

function httpError(status: number) {
  return new ApiError({
    kind: "http",
    status,
    code: `HTTP_${status}`,
    message: "Fixture error",
  });
}

function setup(platform = createPlatform()) {
  const store = createAuthStore();

  const api = {
    getCsrfToken: vi.fn(async () => "fixture-csrf"),
    refresh: vi.fn<(csrfToken: string) => Promise<LoginData>>().mockResolvedValue(data),
    logout: vi.fn(async () => undefined),
    logoutAll: vi.fn(async (_accessToken: string, _csrfToken: string) => undefined),
  };

  const service = createSessionService(api, store, platform);

  return { store, api, platform, service };
}

describe("Session restoration", () => {
  it("restores a session on startup", async () => {
    const { service, api, store } = setup();

    await service.bootstrap();

    expect(api.getCsrfToken).toHaveBeenCalledWith("session");
    expect(api.refresh).toHaveBeenCalledWith("fixture-csrf");
    expect(store.getState().status).toBe("authenticated");
  });

  it("treats a missing refresh cookie as anonymous", async () => {
    const { service, api, store } = setup();

    api.getCsrfToken.mockRejectedValueOnce(httpError(401));

    await service.bootstrap();

    expect(store.getState().status).toBe("anonymous");
    expect(api.refresh).not.toHaveBeenCalled();
  });

  it("distinguishes dependency failure from an expired session", async () => {
    const { service, api, store } = setup();

    api.getCsrfToken.mockRejectedValueOnce(httpError(503));

    await expect(service.bootstrap()).rejects.toMatchObject({
      status: 503,
    });

    expect(store.getState().status).toBe("unavailable");
  });

  it("deduplicates concurrent refresh calls", async () => {
    const { service, api } = setup();

    const first = service.refreshSession();
    const second = service.refreshSession();

    expect(first).toBe(second);

    await Promise.all([first, second]);

    expect(api.getCsrfToken).toHaveBeenCalledTimes(1);
    expect(api.refresh).toHaveBeenCalledTimes(1);
  });

  it("does not automatically retry a failed refresh mutation", async () => {
    const { service, api, store } = setup();

    api.refresh.mockRejectedValueOnce(httpError(503));

    await expect(service.refreshSession()).rejects.toMatchObject({
      status: 503,
    });

    expect(api.refresh).toHaveBeenCalledTimes(1);
    expect(store.getState().status).toBe("unavailable");
  });

  it("supports explicit recovery after temporary failure", async () => {
    const { service, api, store } = setup();

    api.refresh.mockRejectedValueOnce(httpError(503));

    await expect(service.refreshSession()).rejects.toMatchObject({
      status: 503,
    });

    await service.refreshSession();

    expect(api.refresh).toHaveBeenCalledTimes(2);
    expect(store.getState().status).toBe("authenticated");
  });
});

describe("Cross-tab coordination", () => {
  it("serializes rotations and fetches fresh CSRF for each tab", async () => {
    const platform = createPlatform();

    const first = setup(platform);
    const second = setup(platform);

    let cookieVersion = 0;
    const received: string[] = [];

    for (const tab of [first, second]) {
      tab.api.getCsrfToken.mockImplementation(async () => {
        return `csrf-${cookieVersion}`;
      });

      tab.api.refresh.mockImplementation(async (csrf?: string) => {
        expect(csrf).toBe(`csrf-${cookieVersion}`);

        received.push(csrf!);
        cookieVersion++;

        return data;
      });
    }

    await Promise.all([first.service.bootstrap(), second.service.bootstrap()]);

    expect(received).toEqual(["csrf-0", "csrf-1"]);
    expect(first.store.getState().status).toBe("authenticated");
    expect(second.store.getState().status).toBe("authenticated");
  });

  it("invalidates a previous tab after a login boundary change", async () => {
    const platform = createPlatform();
    const first = setup(platform);
    const second = setup(platform);

    await first.service.bootstrap();

    await second.service.coordinatedLogin(async () => {
      const generation = second.store.getState().beginTransition();

      second.store.getState().acceptSession(generation, data);
    });

    expect(first.service.observeBoundary()).toBe(false);
    expect(first.store.getState().session).toBeNull();
    expect(first.store.getState().status).toBe("anonymous");
  });

  it("does not restore an obsolete refresh result", async () => {
    const { service, api, store } = setup();

    api.refresh.mockImplementationOnce(async () => {
      store.getState().clearSession(store.getState().generation);

      return data;
    });

    await expect(service.refreshSession()).rejects.toMatchObject({
      code: "AUTH_STATE_CHANGED",
    });

    expect(store.getState().session).toBeNull();
  });

  it("fails closed when browser coordination is unavailable", async () => {
    const action = vi.fn(async () => undefined);

    await expect(browserAuthPlatform.exclusive(action)).rejects.toMatchObject({
      code: "AUTH_COORDINATION_UNAVAILABLE",
    });

    expect(action).not.toHaveBeenCalled();
  });
});

describe("Logout lifecycle", () => {
  it("clears authentication and invalidates other tabs", async () => {
    const platform = createPlatform();
    const first = setup(platform);
    const second = setup(platform);

    await first.service.bootstrap();
    await second.service.bootstrap();

    await first.service.signOut();

    expect(first.api.logout).toHaveBeenCalledTimes(1);
    expect(first.store.getState().status).toBe("anonymous");
    expect(first.store.getState().session).toBeNull();

    expect(second.service.observeBoundary()).toBe(false);
    expect(second.store.getState().session).toBeNull();
  });

  it("does not report successful logout after a dependency failure", async () => {
    const { service, api, store } = setup();

    await service.bootstrap();

    api.logout.mockRejectedValueOnce(httpError(503));

    await expect(service.signOut()).rejects.toMatchObject({
      status: 503,
    });

    expect(store.getState().status).toBe("unavailable");
    expect(store.getState().session).toBeNull();
  });
});

describe("Global logout", () => {
  it("uses fresh CSRF and bearer while holding the shared lock", async () => {
    const platform = createPlatform();
    const first = setup(platform);
    const second = setup(platform);
    await first.service.bootstrap();
    await second.service.bootstrap();
    await first.service.signOut(true);
    expect(first.api.logoutAll).toHaveBeenCalledWith(data.accessToken, "fixture-csrf");
    expect(first.api.logout).not.toHaveBeenCalled();
    expect(first.store.getState().status).toBe("anonymous");
    expect(second.service.observeBoundary()).toBe(false);
  });
  it("does not treat an unauthorized global logout as confirmed", async () => {
    const { service, api, store } = setup();
    await service.bootstrap();
    api.logoutAll.mockRejectedValueOnce(httpError(401));
    await expect(service.signOut(true)).rejects.toMatchObject({ status: 401 });
    expect(store.getState().status).toBe("unavailable");
  });
});
