import { readUniqueHeader } from "../lib/security-credentials.js";
import { Router } from "express";
import type { RefreshData } from "@corporate-web/contracts";
import { env } from "../config/env.js";
import { readRefreshCookie, setRefreshCookie, clearRefreshCookie } from "../lib/auth-cookie.js";
import { verifySessionCsrf, issueSessionCsrf, clearSessionCsrf } from "../lib/csrf.js";
import { consumeRefreshAttempt } from "../lib/login-rate-limit.js";
import { enforceLimit } from "../controllers/auth.controller.js";
import { PrismaRefreshSessionRepository } from "../repositories/refresh-session.repository.js";
import { RefreshService } from "../services/refresh.service.js";
import { AppError } from "../utils/app-error.js";
import { sendSuccess } from "../utils/api-response.js";

export interface RefreshRouteDependencies {
  service: Pick<RefreshService, "refresh">;
  limit: typeof consumeRefreshAttempt;
}
export function createRefreshRouter(
  dependencies: RefreshRouteDependencies = {
    service: new RefreshService(new PrismaRefreshSessionRepository()),
    limit: consumeRefreshAttempt,
  },
): Router {
  const router = Router();
  router.post("/refresh", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const origin = readUniqueHeader(req, "Origin");
    if (!origin || !env.CORS_ORIGINS.includes(origin))
      throw new AppError("CSRF validation failed", 403, "FORBIDDEN");
    const token = readRefreshCookie(req);
    if (!token) throw new AppError("Authentication required", 401, "UNAUTHORIZED");
    if (!verifySessionCsrf(req, token))
      throw new AppError("CSRF validation failed", 403, "FORBIDDEN");
    enforceLimit(res, await dependencies.limit(req.ip ?? req.socket.remoteAddress ?? "unknown"));
    try {
      const result = await dependencies.service.refresh(token);
      setRefreshCookie(res, result.refreshToken, result.sessionExpiresAt);
      const csrfToken = issueSessionCsrf(res, result.refreshToken);
      const data: RefreshData = {
        user: result.user,
        accessToken: result.accessToken,
        expiresIn: result.expiresIn,
        tokenType: "Bearer",
        csrfToken,
      };
      sendSuccess(res, data);
    } catch (error) {
      if (error instanceof AppError && error.statusCode === 401) {
        clearRefreshCookie(res);
        clearSessionCsrf(res);
      }
      throw error;
    }
  });
  return router;
}
