import { readUniqueHeader } from "../lib/security-credentials.js";
import { Router, type RequestHandler } from "express";
import { createRefreshRouter } from "./refresh.routes.js";
import { env } from "../config/env.js";
import { AppError } from "../utils/app-error.js";
import { verifyLoginCsrf } from "../lib/csrf.js";
import { consumeCsrfRequest, consumeLoginAttempt } from "../lib/login-rate-limit.js";
import type { AuthService } from "../services/auth.service.js";
import { authService } from "../modules/auth.module.js";
import { createCsrfController, createLoginController } from "../controllers/auth.controller.js";
import { validateRequest } from "../middlewares/validate-request.middleware.js";
import { csrfQuerySchema, loginRequestSchema } from "../schemas/auth.schema.js";

const csrfDenied = () => new AppError("CSRF validation failed", 403, "FORBIDDEN");
const allowCsrfFetch: RequestHandler = (req, _res, next) => {
  const origin = readUniqueHeader(req, "Origin");
  if (
    (origin !== undefined && !env.CORS_ORIGINS.includes(origin)) ||
    readUniqueHeader(req, "X-CSRF-Token") !== "fetch"
  ) {
    next(csrfDenied());
    return;
  }
  next();
};
const protectLogin: RequestHandler = (req, _res, next) => {
  const origin = readUniqueHeader(req, "Origin");
  if (!origin || !env.CORS_ORIGINS.includes(origin) || !verifyLoginCsrf(req)) {
    next(csrfDenied());
    return;
  }
  if (!req.is("application/json")) {
    next(new AppError("Expected application/json", 415, "UNSUPPORTED_MEDIA_TYPE"));
    return;
  }
  next();
};
export interface AuthRouteDependencies {
  service: Pick<AuthService, "login">;
  loginLimit: typeof consumeLoginAttempt;
  csrfLimit: typeof consumeCsrfRequest;
}
export function createAuthRouter(
  dependencies: AuthRouteDependencies = {
    service: authService,
    loginLimit: consumeLoginAttempt,
    csrfLimit: consumeCsrfRequest,
  },
): Router {
  const router = Router();
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  router.get(
    "/csrf",
    allowCsrfFetch,
    validateRequest({ query: csrfQuerySchema }),
    createCsrfController(dependencies.csrfLimit),
  );
  router.post(
    "/login",
    protectLogin,
    validateRequest({ body: loginRequestSchema }),
    createLoginController(dependencies.service, dependencies.loginLimit),
  );
  router.use(createRefreshRouter());
  return router;
}
