import { corporateEditorialBatchSchema } from "@corporate-web/contracts";
import { applyEditorialBatch } from "../modules/corporate-content/editorial-batch.repository.js";
import { Router, type RequestHandler } from "express";
import {
  createCaseStudySchema,
  caseStudyIdParamsSchema,
  caseStudyListQuerySchema,
  caseStudyMediaSchema,
  caseStudyTranslationInputSchema,
  caseStudyTranslationParamsSchema,
  updateCaseStudySchema,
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
import { consumeCaseStudyRequests } from "../lib/login-rate-limit.js";
import { prisma } from "../lib/prisma.js";
import { CaseStudyRepository } from "../modules/corporate-content/case-study.repository.js";
import { CaseStudyManagementService } from "../modules/corporate-content/case-study.service.js";
import { sendCreated, sendNoContent, sendPaginated, sendSuccess } from "../utils/api-response.js";

export function createCaseStudyRouter(): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(
    new SessionManagementService(new PrismaSessionManagementRepository()),
  );
  const caseStudy = new CaseStudyManagementService(new CaseStudyRepository(prisma));
  const limit: RequestHandler = async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    enforceLimit(
      res,
      await consumeCaseStudyRequests(
        req.ip ?? req.socket.remoteAddress ?? "unknown",
        getAuthentication(res).user.id,
        req.method !== "GET" && req.method !== "HEAD",
      ),
    );
    next();
  };
  const read = [authenticate, requirePermissions("case-studies:read"), limit];
  const create = [authenticate, requirePermissions("case-studies:create"), limit];
  const update = [authenticate, requirePermissions("case-studies:update"), limit];
  const remove = [authenticate, requirePermissions("case-studies:delete"), limit];
  const base = "/admin/case-studies";
  const detail = `${base}/:id`;
  const translations = `${detail}/translations`;
  const translation = `${translations}/:locale`;
  const media = `${detail}/media`;
  const params = { params: caseStudyIdParamsSchema };
  const localized = { params: caseStudyTranslationParamsSchema };
  router.patch(
    `${base}/editorial-batch`,
    ...update,
    validateRequest({ body: corporateEditorialBatchSchema }),
    async (req, res) => {
      sendSuccess(res, await applyEditorialBatch(prisma, "case-studies", req.body));
    },
  );
  router.get(
    base,
    ...read,
    validateRequest({ query: caseStudyListQuerySchema }),
    async (req, res) => {
      sendPaginated(res, await caseStudy.list(req.query));
    },
  );
  router.post(
    base,
    ...create,
    validateRequest({ body: createCaseStudySchema }),
    async (req, res) => {
      sendCreated(res, await caseStudy.create(req.body));
    },
  );
  router.get(detail, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await caseStudy.detail(caseStudyIdParamsSchema.parse(req.params).id));
  });
  router.patch(
    detail,
    ...update,
    validateRequest({ ...params, body: updateCaseStudySchema }),
    async (req, res) => {
      sendSuccess(
        res,
        await caseStudy.update(caseStudyIdParamsSchema.parse(req.params).id, req.body),
      );
    },
  );
  router.delete(detail, ...remove, validateRequest(params), async (req, res) => {
    await caseStudy.remove(caseStudyIdParamsSchema.parse(req.params).id);
    sendNoContent(res);
  });
  router.get(translations, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await caseStudy.translations(caseStudyIdParamsSchema.parse(req.params).id));
  });
  router.get(translation, ...read, validateRequest(localized), async (req, res) => {
    sendSuccess(
      res,
      await caseStudy.translation(caseStudyTranslationParamsSchema.parse(req.params).id),
    );
  });
  router.put(
    translation,
    ...update,
    validateRequest({ ...localized, body: caseStudyTranslationInputSchema }),
    async (req, res) => {
      sendSuccess(
        res,
        await caseStudy.putTranslation(
          caseStudyTranslationParamsSchema.parse(req.params).id,
          req.body,
        ),
      );
    },
  );
  router.delete(translation, ...update, validateRequest(localized), async (req, res) => {
    await caseStudy.removeTranslation(caseStudyTranslationParamsSchema.parse(req.params).id);
    sendNoContent(res);
  });
  router.get(media, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await caseStudy.media(caseStudyIdParamsSchema.parse(req.params).id));
  });
  router.patch(
    media,
    ...update,
    validateRequest({ ...params, body: caseStudyMediaSchema }),
    async (req, res) => {
      sendSuccess(
        res,
        await caseStudy.setMedia(caseStudyIdParamsSchema.parse(req.params).id, req.body),
      );
    },
  );
  return router;
}
