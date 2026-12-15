import { corporateEditorialBatchSchema } from "@corporate-web/contracts";
import { applyEditorialBatch } from "../modules/corporate-content/editorial-batch.repository.js";
import { Router, type RequestHandler } from "express";
import {
  createFaqSchema,
  faqIdParamsSchema,
  faqListQuerySchema,
  faqTranslationInputSchema,
  faqTranslationParamsSchema,
  updateFaqSchema,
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
import { consumeFaqRequests } from "../lib/login-rate-limit.js";
import { prisma } from "../lib/prisma.js";
import { FaqRepository } from "../modules/corporate-content/faq.repository.js";
import { FaqManagementService } from "../modules/corporate-content/faq.service.js";
import { sendCreated, sendNoContent, sendPaginated, sendSuccess } from "../utils/api-response.js";

export function createFaqRouter(): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(
    new SessionManagementService(new PrismaSessionManagementRepository()),
  );
  const faq = new FaqManagementService(new FaqRepository(prisma));
  const limit: RequestHandler = async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    enforceLimit(
      res,
      await consumeFaqRequests(
        req.ip ?? req.socket.remoteAddress ?? "unknown",
        getAuthentication(res).user.id,
        req.method !== "GET" && req.method !== "HEAD",
      ),
    );
    next();
  };
  const read = [authenticate, requirePermissions("faqs:read"), limit];
  const create = [authenticate, requirePermissions("faqs:create"), limit];
  const update = [authenticate, requirePermissions("faqs:update"), limit];
  const remove = [authenticate, requirePermissions("faqs:delete"), limit];
  const base = "/admin/faqs";
  const detail = `${base}/:id`;
  const translations = `${detail}/translations`;
  const translation = `${translations}/:locale`;
  const params = { params: faqIdParamsSchema };
  const localized = { params: faqTranslationParamsSchema };
  router.patch(
    `${base}/editorial-batch`,
    ...update,
    validateRequest({ body: corporateEditorialBatchSchema }),
    async (req, res) => {
      sendSuccess(res, await applyEditorialBatch(prisma, "faqs", req.body));
    },
  );
  router.get(base, ...read, validateRequest({ query: faqListQuerySchema }), async (req, res) => {
    sendPaginated(res, await faq.list(req.query));
  });
  router.post(base, ...create, validateRequest({ body: createFaqSchema }), async (req, res) => {
    sendCreated(res, await faq.create(req.body));
  });
  router.get(detail, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await faq.detail(faqIdParamsSchema.parse(req.params).id));
  });
  router.patch(
    detail,
    ...update,
    validateRequest({ ...params, body: updateFaqSchema }),
    async (req, res) => {
      sendSuccess(res, await faq.update(faqIdParamsSchema.parse(req.params).id, req.body));
    },
  );
  router.delete(detail, ...remove, validateRequest(params), async (req, res) => {
    await faq.remove(faqIdParamsSchema.parse(req.params).id);
    sendNoContent(res);
  });
  router.get(translations, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await faq.translations(faqIdParamsSchema.parse(req.params).id));
  });
  router.get(translation, ...read, validateRequest(localized), async (req, res) => {
    sendSuccess(res, await faq.translation(faqTranslationParamsSchema.parse(req.params).id));
  });
  router.put(
    translation,
    ...update,
    validateRequest({ ...localized, body: faqTranslationInputSchema }),
    async (req, res) => {
      sendSuccess(
        res,
        await faq.putTranslation(faqTranslationParamsSchema.parse(req.params).id, req.body),
      );
    },
  );
  router.delete(translation, ...update, validateRequest(localized), async (req, res) => {
    await faq.removeTranslation(faqTranslationParamsSchema.parse(req.params).id);
    sendNoContent(res);
  });
  return router;
}
