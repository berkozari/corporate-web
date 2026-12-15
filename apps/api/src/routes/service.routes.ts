import { corporateEditorialBatchSchema } from "@corporate-web/contracts";
import { applyEditorialBatch } from "../modules/corporate-content/editorial-batch.repository.js";
import { Router, type RequestHandler } from "express";
import {
  createServiceSchema,
  serviceIdParamsSchema,
  serviceListQuerySchema,
  serviceMediaSchema,
  serviceTranslationInputSchema,
  serviceTranslationParamsSchema,
  updateServiceSchema,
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
import { consumeServiceRequests } from "../lib/login-rate-limit.js";
import { prisma } from "../lib/prisma.js";
import { ServiceRepository } from "../modules/corporate-content/service.repository.js";
import { ServiceManagementService } from "../modules/corporate-content/service.service.js";
import { sendCreated, sendNoContent, sendPaginated, sendSuccess } from "../utils/api-response.js";

export function createServiceRouter(): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(
    new SessionManagementService(new PrismaSessionManagementRepository()),
  );
  const service = new ServiceManagementService(new ServiceRepository(prisma));
  const limit: RequestHandler = async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    enforceLimit(
      res,
      await consumeServiceRequests(
        req.ip ?? req.socket.remoteAddress ?? "unknown",
        getAuthentication(res).user.id,
        req.method !== "GET" && req.method !== "HEAD",
      ),
    );
    next();
  };
  const read = [authenticate, requirePermissions("services:read"), limit];
  const create = [authenticate, requirePermissions("services:create"), limit];
  const update = [authenticate, requirePermissions("services:update"), limit];
  const remove = [authenticate, requirePermissions("services:delete"), limit];
  const base = "/admin/services";
  const detail = `${base}/:id`;
  const translations = `${detail}/translations`;
  const translation = `${translations}/:locale`;
  const media = `${detail}/media`;
  const params = { params: serviceIdParamsSchema };
  const localized = { params: serviceTranslationParamsSchema };
  router.patch(
    `${base}/editorial-batch`,
    ...update,
    validateRequest({ body: corporateEditorialBatchSchema }),
    async (req, res) => {
      sendSuccess(res, await applyEditorialBatch(prisma, "services", req.body));
    },
  );
  router.get(
    base,
    ...read,
    validateRequest({ query: serviceListQuerySchema }),
    async (req, res) => {
      sendPaginated(res, await service.list(req.query));
    },
  );
  router.post(base, ...create, validateRequest({ body: createServiceSchema }), async (req, res) => {
    sendCreated(res, await service.create(req.body));
  });
  router.get(detail, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await service.detail(serviceIdParamsSchema.parse(req.params).id));
  });
  router.patch(
    detail,
    ...update,
    validateRequest({ ...params, body: updateServiceSchema }),
    async (req, res) => {
      sendSuccess(res, await service.update(serviceIdParamsSchema.parse(req.params).id, req.body));
    },
  );
  router.delete(detail, ...remove, validateRequest(params), async (req, res) => {
    await service.remove(serviceIdParamsSchema.parse(req.params).id);
    sendNoContent(res);
  });
  router.get(translations, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await service.translations(serviceIdParamsSchema.parse(req.params).id));
  });
  router.get(translation, ...read, validateRequest(localized), async (req, res) => {
    sendSuccess(
      res,
      await service.translation(serviceTranslationParamsSchema.parse(req.params).id),
    );
  });
  router.put(
    translation,
    ...update,
    validateRequest({ ...localized, body: serviceTranslationInputSchema }),
    async (req, res) => {
      sendSuccess(
        res,
        await service.putTranslation(serviceTranslationParamsSchema.parse(req.params).id, req.body),
      );
    },
  );
  router.delete(translation, ...update, validateRequest(localized), async (req, res) => {
    await service.removeTranslation(serviceTranslationParamsSchema.parse(req.params).id);
    sendNoContent(res);
  });
  router.get(media, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await service.media(serviceIdParamsSchema.parse(req.params).id));
  });
  router.patch(
    media,
    ...update,
    validateRequest({ ...params, body: serviceMediaSchema }),
    async (req, res) => {
      sendSuccess(
        res,
        await service.setMedia(serviceIdParamsSchema.parse(req.params).id, req.body),
      );
    },
  );
  return router;
}
