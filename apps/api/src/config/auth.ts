import { env } from "./env.js";

export const authConfig = Object.freeze({
  issuer: "corporate-web-api",
  audience: "corporate-web-admin",

  algorithm: "HS256" as const,
  tokenType: "at+jwt",

  accessTokenTtlSeconds: env.AUTH_ACCESS_TOKEN_TTL_SECONDS,

  sessionTtlSeconds: env.AUTH_SESSION_TTL_SECONDS,

  refreshCookieName: "corporate_web_refresh",
  refreshCookiePath: "/api/v1/auth",

  secureCookies: env.NODE_ENV === "production",
});
