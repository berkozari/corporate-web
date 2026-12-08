import { readUniqueHeader } from "../lib/security-credentials.js";
import type { RequestHandler, Response } from "express";
import { AppError } from "../utils/app-error.js";
import {
  authenticationRequired,
  type AuthenticationContext,
  type SessionManagementService,
} from "../services/session-management.service.js";
// Store verified authentication data in request-scoped response locals.
export function createAuthenticateMiddleware(
  service: Pick<SessionManagementService, "authenticate">,
): RequestHandler {
  return async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    try {
      res.locals.auth = await service.authenticate(readUniqueHeader(req, "Authorization"));
      next();
    } catch (error) {
      if (error instanceof AppError && error.statusCode === 401)
        res.set("WWW-Authenticate", "Bearer");
      next(error);
    }
  };
}
export function getAuthentication(res: Response): AuthenticationContext {
  const context = res.locals.auth as AuthenticationContext | undefined;
  if (!context) throw authenticationRequired();
  return context;
}
