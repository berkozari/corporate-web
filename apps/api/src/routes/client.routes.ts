import { corporateEditorialBatchSchema } from "@corporate-web/contracts";
import { applyEditorialBatch } from "../modules/corporate-content/editorial-batch.repository.js";
import { Router, type RequestHandler } from "express";
import {
  createClientSchema,
  clientIdParamsSchema,
  clientListQuerySchema,
  clientMediaSchema,
  clientTranslationInputSchema,
  clientTranslationParamsSchema,
  updateClientSchema,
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
import { consumeClientRequests } from "../lib/login-rate-limit.js";
import { prisma } from "../lib/prisma.js";
import { ClientRepository } from "../modules/corporate-content/client.repository.js";
import { ClientManagementService } from "../modules/corporate-content/client.service.js";
import { sendCreated, sendNoContent, sendPaginated, sendSuccess } from "../utils/api-response.js";

export function createClientRouter(): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(
    new SessionManagementService(new PrismaSessionManagementRepository()),
  );
  const client = new ClientManagementService(new ClientRepository(prisma));
  const limit: RequestHandler = async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    enforceLimit(
      res,
      await consumeClientRequests(
        req.ip ?? req.socket.remoteAddress ?? "unknown",
        getAuthentication(res).user.id,
        req.method !== "GET" && req.method !== "HEAD",
      ),
    );
    next();
  };
  const read = [authenticate, requirePermissions("clients:read"), limit];
  const create = [authenticate, requirePermissions("clients:create"), limit];
  const update = [authenticate, requirePermissions("clients:update"), limit];
  const remove = [authenticate, requirePermissions("clients:delete"), limit];
  const base = "/admin/clients";
  const detail = `${base}/:id`;
  const translations = `${detail}/translations`;
  const translation = `${translations}/:locale`;
  const media = `${detail}/media`;
  const params = { params: clientIdParamsSchema };
  const localized = { params: clientTranslationParamsSchema };
  router.patch(
    `${base}/editorial-batch`,
    ...update,
    validateRequest({ body: corporateEditorialBatchSchema }),
    async (req, res) => {
      sendSuccess(res, await applyEditorialBatch(prisma, "clients", req.body));
    },
  );
  router.get(base, ...read, validateRequest({ query: clientListQuerySchema }), async (req, res) => {
    sendPaginated(res, await client.list(req.query));
  });
  router.post(base, ...create, validateRequest({ body: createClientSchema }), async (req, res) => {
    sendCreated(res, await client.create(req.body));
  });
  router.get(detail, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await client.detail(clientIdParamsSchema.parse(req.params).id));
  });
  router.patch(
    detail,
    ...update,
    validateRequest({ ...params, body: updateClientSchema }),
    async (req, res) => {
      sendSuccess(res, await client.update(clientIdParamsSchema.parse(req.params).id, req.body));
    },
  );
  router.delete(detail, ...remove, validateRequest(params), async (req, res) => {
    await client.remove(clientIdParamsSchema.parse(req.params).id);
    sendNoContent(res);
  });
  router.get(translations, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await client.translations(clientIdParamsSchema.parse(req.params).id));
  });
  router.get(translation, ...read, validateRequest(localized), async (req, res) => {
    sendSuccess(res, await client.translation(clientTranslationParamsSchema.parse(req.params).id));
  });
  router.put(
    translation,
    ...update,
    validateRequest({ ...localized, body: clientTranslationInputSchema }),
    async (req, res) => {
      sendSuccess(
        res,
        await client.putTranslation(clientTranslationParamsSchema.parse(req.params).id, req.body),
      );
    },
  );
  router.delete(translation, ...update, validateRequest(localized), async (req, res) => {
    await client.removeTranslation(clientTranslationParamsSchema.parse(req.params).id);
    sendNoContent(res);
  });
  router.get(media, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await client.media(clientIdParamsSchema.parse(req.params).id));
  });
  router.patch(
    media,
    ...update,
    validateRequest({ ...params, body: clientMediaSchema }),
    async (req, res) => {
      sendSuccess(res, await client.setMedia(clientIdParamsSchema.parse(req.params).id, req.body));
    },
  );
  return router;
}
