import type { RequestHandler, Response } from "express";
import type { LoginData } from "@corporate-web/contracts";
import { setRefreshCookie, readRefreshCookie } from "../lib/auth-cookie.js";
import { issuePreSessionCsrf, issueSessionCsrf } from "../lib/csrf.js";
import type { AuthService } from "../services/auth.service.js";
import { AppError } from "../utils/app-error.js";
import { sendSuccess } from "../utils/api-response.js";
import { csrfQuerySchema, loginRequestSchema } from "../schemas/auth.schema.js";

export function enforceLimit(res: Response, retryAfter: number): void {
  if (retryAfter > 0) {
    res.set("Retry-After", String(retryAfter));
    throw new AppError("Too many requests", 429, "TOO_MANY_REQUESTS");
  }
}
export function createCsrfController(limit: (ip: string) => Promise<number>): RequestHandler {
  return async (req, res) => {
    const { purpose } = csrfQuerySchema.parse(req.query);
    enforceLimit(res, await limit(req.ip ?? req.socket.remoteAddress ?? "unknown"));
    if (purpose === "session") {
      const refresh = readRefreshCookie(req);
      if (!refresh) throw new AppError("Authentication required", 401, "UNAUTHORIZED");
      sendSuccess(res, { csrfToken: issueSessionCsrf(res, refresh) });
      return;
    }
    sendSuccess(res, { csrfToken: issuePreSessionCsrf(res) });
  };
}
export function createLoginController(
  service: Pick<AuthService, "login">,
  limit: (ip: string, email: string) => Promise<number>,
): RequestHandler {
  return async (req, res) => {
    const input = loginRequestSchema.parse(req.body);
    enforceLimit(res, await limit(req.ip ?? req.socket.remoteAddress ?? "unknown", input.email));
    const result = await service.login(input);
    setRefreshCookie(res, result.refreshToken, result.sessionExpiresAt);
    const csrfToken = issueSessionCsrf(res, result.refreshToken);
    const data: LoginData = {
      user: result.user,
      accessToken: result.accessToken,
      expiresIn: result.expiresIn,
      tokenType: "Bearer",
      csrfToken,
    };
    sendSuccess(res, data);
  };
}
