import { registerRevisionRoutes } from "./revision.routes.js";
import { getPublicationReadiness } from "../controllers/publication-readiness.controller.js";
import { pageTranslationParamsSchema, pageTranslationInputSchema } from "@corporate-web/contracts";
import { createTranslationController } from "../controllers/translation.controller.js";
import { TranslationRepository } from "../modules/localization/translation.repository.js";
import { TranslationService } from "../modules/localization/translation.service.js";

import { createPageMediaController } from "../controllers/page-media.controller.js";
import { PageMediaService } from "../modules/pages/page-media.service.js";
import { PageSeoService, PrismaPageSeoRepository } from "../modules/pages/page-seo.service.js";
import { PagePublicationService } from "../modules/pages/page-publication.service.js";
import { PrismaPagePublicationRepository } from "../modules/pages/page-publication.repository.js";
import { Router, type RequestHandler } from "express";
import {
  updatePageMediaSchema,
  updatePageSeoSchema,
  pagePublicationBodySchema,
  pageSlugAvailabilityQuerySchema,
  createPageSchema,
  updatePageSchema,
  pageListQuerySchema,
  pageIdParamsSchema,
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
import { PageService } from "../modules/pages/page.service.js";
import { PrismaPageRepository } from "../modules/pages/prisma-page.repository.js";
import {
  createPageSeoController,
  createPagePublicationController,
  createPageController,
  createPageSlugController,
} from "../controllers/page.controller.js";

export function createPageRouter(): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(
    new SessionManagementService(new PrismaSessionManagementRepository()),
  );
  const controller = createPageController(new PageService(new PrismaPageRepository(prisma)));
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
  router.get(
    "/admin/pages",
    authenticate,
    requirePermissions("pages:read"),
    limit,
    validateRequest({ query: pageListQuerySchema }),
    controller.list,
  );
  router.get(
    "/admin/pages/slug-availability",
    authenticate,
    requirePermissions("pages:read"),
    limit,
    validateRequest({ query: pageSlugAvailabilityQuerySchema }),
    createPageSlugController((candidates, excludePageId) =>
      new PrismaPageRepository(prisma).findTakenSlugs(candidates, excludePageId),
    ),
  );
  router.get(
    "/admin/pages/:id",
    authenticate,
    requirePermissions("pages:read"),
    limit,
    validateRequest({ params: pageIdParamsSchema }),
    controller.detail,
  );
  router.post(
    "/admin/pages",
    authenticate,
    requirePermissions("pages:create"),
    limit,
    validateRequest({ body: createPageSchema }),
    controller.create,
  );
  router.patch(
    "/admin/pages/:id",
    authenticate,
    requirePermissions("pages:update"),
    limit,
    validateRequest({ params: pageIdParamsSchema, body: updatePageSchema }),
    controller.update,
  );
  router.delete(
    "/admin/pages/:id",
    authenticate,
    requirePermissions("pages:delete"),
    limit,
    validateRequest({ params: pageIdParamsSchema }),
    controller.remove,
  );
  const publication = createPagePublicationController(
    new PagePublicationService(new PrismaPagePublicationRepository(prisma)),
  );
  router.post(
    "/admin/pages/:id/publish",
    authenticate,
    requirePermissions("pages:publish"),
    limit,
    validateRequest({ params: pageIdParamsSchema, body: pagePublicationBodySchema }),
    publication.publish,
  );
  router.post(
    "/admin/pages/:id/unpublish",
    authenticate,
    requirePermissions("pages:publish"),
    limit,
    validateRequest({ params: pageIdParamsSchema, body: pagePublicationBodySchema }),
    publication.unpublish,
  );
  router.patch(
    "/admin/pages/:id/seo",
    authenticate,
    requirePermissions("pages:update"),
    limit,
    validateRequest({ params: pageIdParamsSchema, body: updatePageSeoSchema }),
    createPageSeoController(new PageSeoService(new PrismaPageSeoRepository(prisma))),
  );
  const media = createPageMediaController(new PageMediaService(prisma));
  router.get(
    "/admin/pages/:id/media",
    authenticate,
    requirePermissions("pages:read"),
    limit,
    validateRequest({ params: pageIdParamsSchema }),
    media.get,
  );
  router.patch(
    "/admin/pages/:id/media",
    authenticate,
    requirePermissions("pages:update"),
    limit,
    validateRequest({ params: pageIdParamsSchema, body: updatePageMediaSchema }),
    media.update,
  );

  const translations = createTranslationController(
    new TranslationService(new TranslationRepository(prisma)),
  );

  const translationBase = "/admin/pages/:id/translations";
  const translationDetail = `${translationBase}/:locale`;

  router.get(
    translationBase,
    authenticate,
    requirePermissions("pages:read"),
    limit,
    validateRequest({ params: pageIdParamsSchema }),
    translations.list,
  );

  router.get(
    translationDetail,
    authenticate,
    requirePermissions("pages:read"),
    limit,
    validateRequest({ params: pageTranslationParamsSchema }),
    translations.detail,
  );

  router.post(
    translationDetail,
    authenticate,
    requirePermissions("pages:create"),
    limit,
    validateRequest({
      params: pageTranslationParamsSchema,
      body: pageTranslationInputSchema,
    }),
    translations.create,
  );

  router.put(
    translationDetail,
    authenticate,
    requirePermissions("pages:update"),
    limit,
    validateRequest({
      params: pageTranslationParamsSchema,
      body: pageTranslationInputSchema,
    }),
    translations.replace,
  );

  router.delete(
    translationDetail,
    authenticate,
    requirePermissions("pages:delete"),
    limit,
    validateRequest({ params: pageTranslationParamsSchema }),
    translations.remove,
  );

  router.get(
    "/admin/pages/:id/publication-readiness",
    authenticate,
    requirePermissions("pages:read"),
    limit,
    validateRequest({ params: pageIdParamsSchema }),
    getPublicationReadiness,
  );

  registerRevisionRoutes(router, authenticate, limit);
  return router;
}
