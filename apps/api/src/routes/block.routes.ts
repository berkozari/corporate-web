import {
  blockTranslationParamsSchema,
  blockTranslationInputSchema,
} from "@corporate-web/contracts";
import { BlockTranslationRepository } from "../modules/localization/block-translation.repository.js";
import { createBlockTranslationController } from "../controllers/block-translation.controller.js";
import { Router, type RequestHandler } from "express";
import {
  blockPageParamsSchema,
  blockIdParamsSchema,
  createPageBlockSchema,
  updatePageBlockSchema,
  reorderPageBlocksSchema,
} from "@corporate-web/contracts";
import {
  createAuthenticateMiddleware,
  getAuthentication,
} from "../middlewares/authenticate.middleware.js";
import { requirePermissions } from "../middlewares/authorize.middleware.js";
import { validateRequest } from "../middlewares/validate-request.middleware.js";
import { PrismaSessionManagementRepository } from "../repositories/session-management.repository.js";
import { SessionManagementService } from "../services/session-management.service.js";
import { enforceLimit } from "../controllers/auth.controller.js";
import { consumePageRequests } from "../lib/login-rate-limit.js";
import { prisma } from "../lib/prisma.js";
import { BlockService } from "../modules/page-builder/block.service.js";
import { PrismaBlockRepository } from "../modules/page-builder/prisma-block.repository.js";
import { createBlockController } from "../controllers/block.controller.js";

export function createBlockRouter(): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(
    new SessionManagementService(new PrismaSessionManagementRepository()),
  );
  const controller = createBlockController(new BlockService(new PrismaBlockRepository(prisma)));
  const limit: RequestHandler = async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    enforceLimit(
      res,
      await consumePageRequests(
        req.ip ?? req.socket.remoteAddress ?? "unknown",
        getAuthentication(res).user.id,
        req.method !== "GET" && req.method !== "HEAD",
      ),
    );
    next();
  };
  const base = "/admin/pages/:pageId/blocks";
  router.get(
    base,
    authenticate,
    requirePermissions("pages:read"),
    limit,
    validateRequest({ params: blockPageParamsSchema }),
    controller.list,
  );
  router.put(
    `${base}/order`,
    authenticate,
    requirePermissions("pages:update"),
    limit,
    validateRequest({ params: blockPageParamsSchema, body: reorderPageBlocksSchema }),
    controller.reorder,
  );
  router.get(
    `${base}/:blockId`,
    authenticate,
    requirePermissions("pages:read"),
    limit,
    validateRequest({ params: blockIdParamsSchema }),
    controller.detail,
  );
  router.post(
    base,
    authenticate,
    requirePermissions("pages:create"),
    limit,
    validateRequest({ params: blockPageParamsSchema, body: createPageBlockSchema }),
    controller.create,
  );
  router.patch(
    `${base}/:blockId`,
    authenticate,
    requirePermissions("pages:update"),
    limit,
    validateRequest({ params: blockIdParamsSchema, body: updatePageBlockSchema }),
    controller.update,
  );
  router.delete(
    `${base}/:blockId`,
    authenticate,
    requirePermissions("pages:delete"),
    limit,
    validateRequest({ params: blockIdParamsSchema }),
    controller.remove,
  );

  const translations = createBlockTranslationController(new BlockTranslationRepository(prisma));

  const translationList = "/admin/pages/:pageId/block-translations";

  const translationDetail = "/admin/pages/:pageId/blocks/:blockId/translations/:locale";

  router.get(
    translationList,
    authenticate,
    requirePermissions("pages:read"),
    limit,
    validateRequest({ params: blockPageParamsSchema }),
    translations.list,
  );

  router.get(
    translationDetail,
    authenticate,
    requirePermissions("pages:read"),
    limit,
    validateRequest({ params: blockTranslationParamsSchema }),
    translations.detail,
  );

  router.post(
    translationDetail,
    authenticate,
    requirePermissions("pages:create"),
    limit,
    validateRequest({
      params: blockTranslationParamsSchema,
      body: blockTranslationInputSchema,
    }),
    translations.create,
  );

  router.put(
    translationDetail,
    authenticate,
    requirePermissions("pages:update"),
    limit,
    validateRequest({
      params: blockTranslationParamsSchema,
      body: blockTranslationInputSchema,
    }),
    translations.replace,
  );

  router.delete(
    translationDetail,
    authenticate,
    requirePermissions("pages:delete"),
    limit,
    validateRequest({ params: blockTranslationParamsSchema }),
    translations.remove,
  );

  return router;
}
