import { readUniqueHeader } from "../lib/security-credentials.js";
import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { env } from "../config/env.js";
import { readRefreshCookie, clearRefreshCookie } from "../lib/auth-cookie.js";
import { verifySessionCsrf, clearSessionCsrf } from "../lib/csrf.js";
import { consumeSessionMutation } from "../lib/login-rate-limit.js";
import { enforceLimit } from "../controllers/auth.controller.js";
import {
  createAuthenticateMiddleware,
  getAuthentication,
} from "../middlewares/authenticate.middleware.js";
import { validateRequest } from "../middlewares/validate-request.middleware.js";
import { paginationQuerySchema } from "../schemas/pagination.schema.js";
import { PrismaSessionManagementRepository } from "../repositories/session-management.repository.js";
import {
  authenticationRequired,
  SessionManagementService,
} from "../services/session-management.service.js";
import { AppError } from "../utils/app-error.js";
import { sendSuccess, sendNoContent, sendPaginated } from "../utils/api-response.js";

export interface SessionRouteDependencies {
  service: Pick<
    SessionManagementService,
    "authenticate" | "list" | "logout" | "logoutAll" | "revoke"
  >;
  limit: typeof consumeSessionMutation;
}
const paramsSchema = z.strictObject({ id: z.uuid() });
function defaults(): SessionRouteDependencies {
  return {
    service: new SessionManagementService(new PrismaSessionManagementRepository()),
    limit: consumeSessionMutation,
  };
}
export function createSessionManagementRouter(deps: SessionRouteDependencies = defaults()): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(deps.service);
  const noStore: RequestHandler = (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  };
  const rateLimit: RequestHandler = async (req, res, next) => {
    enforceLimit(res, await deps.limit(req.ip ?? req.socket.remoteAddress ?? "unknown"));
    next();
  };
  const protectCookie: RequestHandler = (req, res, next) => {
    const origin = readUniqueHeader(req, "Origin");
    if (!origin || !env.CORS_ORIGINS.includes(origin))
      throw new AppError("CSRF validation failed", 403, "FORBIDDEN");
    const token = readRefreshCookie(req);
    if (!token) throw authenticationRequired();
    if (!verifySessionCsrf(req, token))
      throw new AppError("CSRF validation failed", 403, "FORBIDDEN");
    res.locals.refreshCredential = token;
    next();
  };
  router.get("/users/me", noStore, authenticate, (_req, res) => {
    sendSuccess(res, getAuthentication(res).user);
  });
  router.get(
    "/auth/sessions",
    noStore,
    authenticate,
    validateRequest({ query: paginationQuerySchema }),
    async (req, res) => {
      sendPaginated(
        res,
        await deps.service.list(getAuthentication(res), paginationQuerySchema.parse(req.query)),
      );
    },
  );
  router.post("/auth/logout", noStore, protectCookie, rateLimit, async (_req, res) => {
    await deps.service.logout(res.locals.refreshCredential as string);
    clearRefreshCookie(res);
    clearSessionCsrf(res);
    sendNoContent(res);
  });
  router.post(
    "/auth/logout-all",
    noStore,
    protectCookie,
    rateLimit,
    authenticate,
    async (_req, res) => {
      await deps.service.logoutAll(getAuthentication(res), res.locals.refreshCredential as string);
      clearRefreshCookie(res);
      clearSessionCsrf(res);
      sendNoContent(res);
    },
  );
  router.delete(
    "/auth/sessions/:id",
    noStore,
    authenticate,
    rateLimit,
    validateRequest({ params: paramsSchema }),
    async (req, res) => {
      await deps.service.revoke(getAuthentication(res), paramsSchema.parse(req.params).id);
      // Bearer-only endpoint never changes ambient browser cookies.
      sendNoContent(res);
    },
  );
  return router;
}
