import { createStore } from "zustand/vanilla";
import type { AuthUser, LoginData } from "@corporate-web/contracts";

import { queryClient } from "@/lib/query-client";

export type AuthStatus = "idle" | "pending" | "authenticated" | "anonymous" | "unavailable";

export interface AuthSession {
  user: AuthUser;
  accessToken: string;
  csrfToken: string;
  expiresAt: number;
  scopeId: string;
}

export interface AuthState {
  status: AuthStatus;
  session: AuthSession | null;
  generation: number;

  beginTransition: () => number;

  acceptSession: (generation: number, data: LoginData, issuedAt?: number) => boolean;

  rotateSession: (generation: number, data: LoginData, issuedAt?: number) => boolean;

  clearSession: (generation: number, status?: "anonymous" | "unavailable") => boolean;
}

function createSession(data: LoginData, scopeId: string, issuedAt: number): AuthSession {
  return {
    user: { ...data.user },
    accessToken: data.accessToken,
    csrfToken: data.csrfToken,
    expiresAt: issuedAt + data.expiresIn * 1000,
    scopeId,
  };
}

export function createAuthStore(onBoundary: () => void = () => {}) {
  return createStore<AuthState>()((set, get) => ({
    status: "idle",
    session: null,
    generation: 0,

    beginTransition: () => {
      const generation = get().generation + 1;

      set({
        status: "pending",
        session: null,
        generation,
      });

      onBoundary();

      return generation;
    },

    acceptSession: (generation, data, issuedAt = Date.now()) => {
      const current = get();

      if (current.generation !== generation || current.status !== "pending") {
        return false;
      }

      const next = generation + 1;

      set({
        status: "authenticated",
        generation: next,
        session: createSession(data, String(next), issuedAt),
      });

      return true;
    },

    rotateSession: (generation, data, issuedAt = Date.now()) => {
      const current = get();

      if (
        current.generation !== generation ||
        current.status !== "authenticated" ||
        !current.session ||
        current.session.user.id !== data.user.id
      ) {
        return false;
      }

      const next = generation + 1;
      const roleChanged = current.session.user.role !== data.user.role;

      set({
        generation: next,
        session: createSession(
          data,
          roleChanged ? String(next) : current.session.scopeId,
          issuedAt,
        ),
      });

      if (roleChanged) onBoundary();

      return true;
    },

    clearSession: (generation, status = "anonymous") => {
      if (get().generation !== generation) return false;

      set({
        status,
        session: null,
        generation: generation + 1,
      });

      onBoundary();

      return true;
    },
  }));
}

export const authStore = createAuthStore(() => {
  queryClient.clear();
});
