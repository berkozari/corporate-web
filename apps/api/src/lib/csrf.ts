import { readUniqueCookie, readUniqueHeader } from "./security-credentials.js";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Request, Response, CookieOptions } from "express";
import { env } from "../config/env.js";
import { authConfig } from "../config/auth.js";
import { hashRefreshToken, isRefreshToken } from "./refresh-token.js";

const secret = Buffer.from(env.AUTH_CSRF_SECRET, "hex");
const prefix = authConfig.secureCookies ? "__Host-" : "";
export const csrfCookieName = `${prefix}corporate_web_csrf`;
export const preSessionCookieName = `${prefix}corporate_web_pre_session`;
const preTtl = 600;
const sessionTtl = 900;
const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: authConfig.secureCookies,
  sameSite: "lax",
  path: "/",
};
const tokenPattern = /^[A-Za-z0-9_-]{43}\.\d{1,12}\.[a-f0-9]{64}$/;
function equal(a: string, b: string): boolean {
  const first = Buffer.from(a);
  const second = Buffer.from(b);
  return first.length === second.length && timingSafeEqual(first, second);
}
export function readAuthCookie(req: Request, name: string): string | null {
  return readUniqueCookie(req, name);
}
function mac(binding: string, nonce: string, expires: string): string {
  return createHmac("sha256", secret)
    .update(JSON.stringify(["csrf-v1", binding, nonce, expires]))
    .digest("hex");
}
export function createCsrfToken(binding: string, ttlSeconds: number, now = Date.now()): string {
  const nonce = randomBytes(32).toString("base64url");
  const expires = String(Math.floor(now / 1000) + ttlSeconds);
  return `${nonce}.${expires}.${mac(binding, nonce, expires)}`;
}
export function verifyCsrfToken(
  binding: string,
  cookie: string | null,
  header: string | undefined,
  now = Date.now(),
): boolean {
  if (
    !cookie ||
    !header ||
    !tokenPattern.test(cookie) ||
    !tokenPattern.test(header) ||
    !equal(cookie, header)
  )
    return false;
  const [nonce, expires, signature] = header.split(".");
  if (!nonce || !expires || !signature || Number(expires) <= Math.floor(now / 1000)) return false;
  return equal(signature, mac(binding, nonce, expires));
}
export function issuePreSessionCsrf(res: Response): string {
  const pre = randomBytes(32).toString("base64url");
  const token = createCsrfToken(`pre:${pre}`, preTtl);
  res.cookie(preSessionCookieName, pre, { ...cookieOptions, maxAge: preTtl * 1000 });
  res.cookie(csrfCookieName, token, { ...cookieOptions, maxAge: preTtl * 1000 });
  return token;
}
export function verifyLoginCsrf(req: Request): boolean {
  const pre = readAuthCookie(req, preSessionCookieName);
  return (
    isRefreshToken(pre) &&
    verifyCsrfToken(
      `pre:${pre}`,
      readAuthCookie(req, csrfCookieName),
      readUniqueHeader(req, "X-CSRF-Token"),
    )
  );
}
// Bound to the current opaque session credential, not merely a browser-wide nonce.
// Refresh rotation must issue a replacement CSRF token for the new credential.
export function issueSessionCsrf(res: Response, refreshToken: string): string {
  const token = createCsrfToken(`session:${hashRefreshToken(refreshToken)}`, sessionTtl);
  res.clearCookie(preSessionCookieName, cookieOptions);
  res.cookie(csrfCookieName, token, { ...cookieOptions, maxAge: sessionTtl * 1000 });
  return token;
}
export function verifySessionCsrf(req: Request, refreshToken: string): boolean {
  return verifyCsrfToken(
    `session:${hashRefreshToken(refreshToken)}`,
    readAuthCookie(req, csrfCookieName),
    readUniqueHeader(req, "X-CSRF-Token"),
  );
}

export function clearSessionCsrf(res: Response): void {
  res.clearCookie(csrfCookieName, cookieOptions);
  res.clearCookie(preSessionCookieName, cookieOptions);
}
