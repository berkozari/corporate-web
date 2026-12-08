import { readUniqueCookie } from "./security-credentials.js";
import type { CookieOptions, Request, Response } from "express";

import { authConfig } from "../config/auth.js";
import { isRefreshToken } from "./refresh-token.js";

export function getRefreshCookieOptions(secure = authConfig.secureCookies): CookieOptions {
  return {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: authConfig.refreshCookiePath,
  };
}

export function setRefreshCookie(response: Response, token: string, sessionExpiresAt: Date): void {
  if (!isRefreshToken(token)) {
    throw new Error("Invalid refresh token format");
  }

  const remaining = sessionExpiresAt.getTime() - Date.now();

  if (!Number.isFinite(remaining) || remaining < 1000) {
    throw new Error("Session has expired");
  }

  const maxAge = Math.min(remaining, authConfig.sessionTtlSeconds * 1000);

  response.set("Cache-Control", "no-store");

  response.cookie(authConfig.refreshCookieName, token, {
    ...getRefreshCookieOptions(),
    maxAge,
  });
}

export function clearRefreshCookie(response: Response): void {
  response.set("Cache-Control", "no-store");

  response.clearCookie(authConfig.refreshCookieName, getRefreshCookieOptions());
}

export function readRefreshCookie(request: Request): string | null {
  const value = readUniqueCookie(request, authConfig.refreshCookieName);
  return isRefreshToken(value) ? value : null;
}
