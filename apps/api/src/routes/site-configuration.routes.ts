import { Router, type RequestHandler } from "express";
import { replaceSiteConfigurationSchema } from "@corporate-web/contracts";
import {
  createAuthenticateMiddleware,
  getAuthentication,
} from "../middlewares/authenticate.middleware.js";
import { requirePermissions } from "../middlewares/authorize.middleware.js";
import { PrismaSessionManagementRepository } from "../repositories/session-management.repository.js";
import { SessionManagementService } from "../services/session-management.service.js";
import { enforceLimit } from "../controllers/auth.controller.js";
import { consumeSiteConfigurationRequests } from "../lib/login-rate-limit.js";
import { prisma } from "../lib/prisma.js";
import {
  readSiteConfiguration,
  replaceSiteConfiguration,
} from "../modules/site-configuration/site-configuration.repository.js";
import { sendSuccess } from "../utils/api-response.js";
import { AppError } from "../utils/app-error.js";
export interface SiteConfigurationRouteDependencies {
  auth: Pick<SessionManagementService, "authenticate">;
  read: () => ReturnType<typeof readSiteConfiguration>;
  replace: (
    input: Parameters<typeof replaceSiteConfiguration>[1],
  ) => ReturnType<typeof replaceSiteConfiguration>;
  limit: typeof consumeSiteConfigurationRequests;
}
function defaults(): SiteConfigurationRouteDependencies {
  return {
    auth: new SessionManagementService(new PrismaSessionManagementRepository()),
    read: () => readSiteConfiguration(prisma),
    replace: (input) => replaceSiteConfiguration(prisma, input),
    limit: consumeSiteConfigurationRequests,
  };
}
export function createSiteConfigurationRouter(
  deps: SiteConfigurationRouteDependencies = defaults(),
): Router {
  const router = Router();
  const base = "/admin/site-configuration";
  const authenticate = createAuthenticateMiddleware(deps.auth);
  const limit: RequestHandler = async (req, res, next) => {
    enforceLimit(
      res,
      await deps.limit(
        req.ip ?? req.socket.remoteAddress ?? "unknown",
        getAuthentication(res).user.id,
        req.method !== "GET" && req.method !== "HEAD",
      ),
    );
    res.set("Cache-Control", "private, no-store");
    next();
  };
  router.use(base, (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  router.get(base, authenticate, requirePermissions("settings:read"), limit, async (_req, res) => {
    sendSuccess(res, await deps.read());
  });
  router.put(
    base,
    authenticate,
    requirePermissions("settings:read", "settings:create", "settings:update"),
    limit,
    async (req, res) => {
      if (!req.is("application/json"))
        throw new AppError("Expected application/json", 415, "UNSUPPORTED_MEDIA_TYPE");
      sendSuccess(res, await deps.replace(replaceSiteConfigurationSchema.parse(req.body)));
    },
  );
  return router;
}
