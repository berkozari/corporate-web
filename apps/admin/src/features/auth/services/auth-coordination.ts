import { ApiError } from "@/services/api/api-error";

export const AUTH_LOCK_NAME = "corporate-web-admin-auth-v1";
export const AUTH_BOUNDARY_KEY = "corporate-web-auth-boundary-v1";

export interface AuthPlatform {
  exclusive<T>(work: () => Promise<T>): Promise<T>;
  readBoundary(): string | null;
  advanceBoundary(): string;
}

function coordinationUnavailable() {
  return new ApiError({
    kind: "unexpected",
    code: "AUTH_COORDINATION_UNAVAILABLE",
    message: "Secure session coordination is unavailable.",
  });
}

export const browserAuthPlatform: AuthPlatform = {
  async exclusive<T>(work: () => Promise<T>): Promise<T> {
    if (typeof navigator === "undefined" || !navigator.locks || !globalThis.isSecureContext) {
      throw coordinationUnavailable();
    }

    return navigator.locks.request(AUTH_LOCK_NAME, { mode: "exclusive" }, work);
  },

  readBoundary() {
    try {
      return window.localStorage.getItem(AUTH_BOUNDARY_KEY);
    } catch {
      throw coordinationUnavailable();
    }
  },

  advanceBoundary() {
    try {
      const value = crypto.randomUUID();

      window.localStorage.setItem(AUTH_BOUNDARY_KEY, value);

      return value;
    } catch {
      throw coordinationUnavailable();
    }
  },
};
