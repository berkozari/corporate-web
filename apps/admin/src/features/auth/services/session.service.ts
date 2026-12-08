import { authStore } from "@/stores/auth.store";
import { ApiError, normalizeApiError } from "@/services/api/api-error";

import { authApi } from "./auth.api";
import { browserAuthPlatform, type AuthPlatform } from "./auth-coordination";

function stateChanged() {
  return new ApiError({
    kind: "cancelled",
    code: "AUTH_STATE_CHANGED",
    message: "The authentication state has changed.",
  });
}

function transitionBlocked() {
  return new ApiError({
    kind: "unexpected",
    code: "AUTH_TRANSITION_BLOCKED",
    message: "An authentication operation is already active.",
  });
}

export function createSessionService(
  api: Pick<typeof authApi, "getCsrfToken" | "refresh" | "logout" | "logoutAll"> = authApi,
  store = authStore,
  platform: AuthPlatform = browserAuthPlatform,
) {
  let observedBoundary: string | null | undefined;
  let refreshFlight: Promise<void> | null = null;

  function observeBoundary(): boolean {
    const current = platform.readBoundary();

    if (observedBoundary === undefined) {
      observedBoundary = current;
      return true;
    }

    if (observedBoundary === current) return true;

    observedBoundary = current;

    store.getState().clearSession(store.getState().generation, "anonymous");

    return false;
  }

  function assertBoundary() {
    if (!observeBoundary()) throw stateChanged();
  }

  function advanceBoundary() {
    observedBoundary = platform.advanceBoundary();
  }

  function coordinatedLogin<T>(action: () => Promise<T>): Promise<T> {
    return platform.exclusive(async () => {
      observeBoundary();

      const { status } = store.getState();

      if (status === "authenticated" || status === "pending") {
        throw transitionBlocked();
      }

      advanceBoundary();

      return action();
    });
  }

  async function performRefresh(): Promise<void> {
    await platform.exclusive(async () => {
      assertBoundary();

      if (observedBoundary === null) advanceBoundary();

      const before = store.getState();

      if (before.status === "anonymous" || before.status === "pending") {
        throw transitionBlocked();
      }

      const rotating = before.status === "authenticated";

      const generation = rotating ? before.generation : before.beginTransition();

      try {
        const csrf = await api.getCsrfToken("session");

        if (store.getState().generation !== generation) {
          throw stateChanged();
        }

        assertBoundary();

        const issuedAt = Date.now();
        const result = await api.refresh(csrf);

        assertBoundary();

        const accepted = rotating
          ? store.getState().rotateSession(generation, result, issuedAt)
          : store.getState().acceptSession(generation, result, issuedAt);

        if (!accepted) throw stateChanged();
      } catch (error) {
        const normalized = normalizeApiError(error);

        if (store.getState().generation === generation) {
          const anonymous = normalized.status === 401;

          store.getState().clearSession(generation, anonymous ? "anonymous" : "unavailable");

          if (anonymous && rotating) {
            advanceBoundary();
          }
        }

        throw normalized;
      }
    });
  }

  function refreshSession(): Promise<void> {
    if (refreshFlight) return refreshFlight;

    const operation = performRefresh().finally(() => {
      refreshFlight = null;
    });

    refreshFlight = operation;

    return operation;
  }

  async function bootstrap(): Promise<void> {
    if (store.getState().status !== "idle") {
      if (refreshFlight) await refreshFlight;
      return;
    }

    try {
      await refreshSession();
    } catch (error) {
      if (normalizeApiError(error).status === 401) return;

      if (store.getState().status === "idle") {
        store.getState().clearSession(store.getState().generation, "unavailable");
      }

      throw error;
    }
  }

  async function signOut(all = false): Promise<void> {
    const requestedScope = store.getState().session?.scopeId;
    await platform.exclusive(async () => {
      assertBoundary();

      const before = store.getState();

      if (before.status === "anonymous") {
        if (all) throw transitionBlocked();
        return;
      }
      if (before.status === "pending") throw transitionBlocked();
      if (
        all &&
        (before.status !== "authenticated" ||
          !before.session ||
          before.session.scopeId !== requestedScope ||
          before.session.expiresAt <= Date.now() + 30_000)
      ) {
        throw new ApiError({
          kind: "unexpected",
          code: "REFRESH_REQUIRED",
          message: "Refresh the session list before signing out everywhere.",
        });
      }
      const accessToken = before.session?.accessToken;

      advanceBoundary();

      const generation = before.beginTransition();

      try {
        const csrf = await api.getCsrfToken("session");

        assertBoundary();

        if (store.getState().generation !== generation) {
          throw stateChanged();
        }

        if (all && accessToken) await api.logoutAll(accessToken, csrf);
        else await api.logout(csrf);

        store.getState().clearSession(generation, "anonymous");
      } catch (error) {
        const normalized = normalizeApiError(error);
        const anonymous = !all && normalized.status === 401;

        store.getState().clearSession(generation, anonymous ? "anonymous" : "unavailable");

        if (!anonymous) throw normalized;
      }
    });
  }

  return Object.freeze({
    observeBoundary,
    coordinatedLogin,
    refreshSession,
    bootstrap,
    signOut,
  });
}

export const sessionService = createSessionService();
