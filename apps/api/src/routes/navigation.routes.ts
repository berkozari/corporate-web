import { Router, type RequestHandler } from "express";
import {
  createNavigationMenuSchema,
  replaceNavigationMenuSchema,
  navigationMenuIdSchema,
} from "@corporate-web/contracts";
import {
  createAuthenticateMiddleware,
  getAuthentication,
} from "../middlewares/authenticate.middleware.js";
import { requirePermissions } from "../middlewares/authorize.middleware.js";
import { PrismaSessionManagementRepository } from "../repositories/session-management.repository.js";
import { SessionManagementService } from "../services/session-management.service.js";
import { enforceLimit } from "../controllers/auth.controller.js";
import { consumeJobOpeningManagementRequests } from "../lib/login-rate-limit.js";
import { prisma } from "../lib/prisma.js";
import {
  listNavigationMenus,
  getNavigationMenu,
  createNavigationMenu,
  replaceNavigationMenu,
} from "../modules/navigation/navigation.repository.js";
import { sendCreated, sendSuccess } from "../utils/api-response.js";
export function createNavigationRouter(): Router {
  const router = Router();
  const base = "/admin/navigation/menus";
  const authenticate = createAuthenticateMiddleware(
    new SessionManagementService(new PrismaSessionManagementRepository()),
  );
  // Reuse the existing authenticated management request budget until dedicated navigation limits are introduced.
  const limit: RequestHandler = async (req, res, next) => {
    enforceLimit(
      res,
      await consumeJobOpeningManagementRequests(
        req.ip ?? req.socket.remoteAddress ?? "unknown",
        getAuthentication(res).user.id,
        req.method !== "GET" && req.method !== "HEAD",
      ),
    );
    next();
  };
  router.use(base, (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  const read = [authenticate, requirePermissions("navigation:read"), limit];
  router.get(base, ...read, async (_req, res) => {
    sendSuccess(res, await listNavigationMenus(prisma));
  });
  router.get(`${base}/:id`, ...read, async (req, res) => {
    sendSuccess(res, await getNavigationMenu(prisma, navigationMenuIdSchema.parse(req.params).id));
  });
  router.post(
    base,
    authenticate,
    requirePermissions("navigation:read", "navigation:create"),
    limit,
    async (req, res) => {
      sendCreated(
        res,
        await createNavigationMenu(prisma, createNavigationMenuSchema.parse(req.body)),
      );
    },
  );
  router.put(
    `${base}/:id`,
    authenticate,
    requirePermissions("navigation:read", "navigation:update"),
    limit,
    async (req, res) => {
      sendSuccess(
        res,
        await replaceNavigationMenu(
          prisma,
          navigationMenuIdSchema.parse(req.params).id,
          replaceNavigationMenuSchema.parse(req.body),
        ),
      );
    },
  );
  return router;
}
