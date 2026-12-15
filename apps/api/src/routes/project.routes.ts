import { corporateEditorialBatchSchema } from "@corporate-web/contracts";
import { applyEditorialBatch } from "../modules/corporate-content/editorial-batch.repository.js";
import { Router, type RequestHandler } from "express";
import {
  createProjectSchema,
  projectIdParamsSchema,
  projectListQuerySchema,
  projectMediaSchema,
  projectTranslationInputSchema,
  projectTranslationParamsSchema,
  updateProjectSchema,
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
import { consumeProjectRequests } from "../lib/login-rate-limit.js";
import { prisma } from "../lib/prisma.js";
import { ProjectRepository } from "../modules/corporate-content/project.repository.js";
import { ProjectManagementService } from "../modules/corporate-content/project.service.js";
import { sendCreated, sendNoContent, sendPaginated, sendSuccess } from "../utils/api-response.js";

export function createProjectRouter(): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(
    new SessionManagementService(new PrismaSessionManagementRepository()),
  );
  const project = new ProjectManagementService(new ProjectRepository(prisma));
  const limit: RequestHandler = async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    enforceLimit(
      res,
      await consumeProjectRequests(
        req.ip ?? req.socket.remoteAddress ?? "unknown",
        getAuthentication(res).user.id,
        req.method !== "GET" && req.method !== "HEAD",
      ),
    );
    next();
  };
  const read = [authenticate, requirePermissions("projects:read"), limit];
  const create = [authenticate, requirePermissions("projects:create"), limit];
  const update = [authenticate, requirePermissions("projects:update"), limit];
  const remove = [authenticate, requirePermissions("projects:delete"), limit];
  const base = "/admin/projects";
  const detail = `${base}/:id`;
  const translations = `${detail}/translations`;
  const translation = `${translations}/:locale`;
  const media = `${detail}/media`;
  const params = { params: projectIdParamsSchema };
  const localized = { params: projectTranslationParamsSchema };
  router.patch(
    `${base}/editorial-batch`,
    ...update,
    validateRequest({ body: corporateEditorialBatchSchema }),
    async (req, res) => {
      sendSuccess(res, await applyEditorialBatch(prisma, "projects", req.body));
    },
  );
  router.get(
    base,
    ...read,
    validateRequest({ query: projectListQuerySchema }),
    async (req, res) => {
      sendPaginated(res, await project.list(req.query));
    },
  );
  router.post(base, ...create, validateRequest({ body: createProjectSchema }), async (req, res) => {
    sendCreated(res, await project.create(req.body));
  });
  router.get(detail, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await project.detail(projectIdParamsSchema.parse(req.params).id));
  });
  router.patch(
    detail,
    ...update,
    validateRequest({ ...params, body: updateProjectSchema }),
    async (req, res) => {
      sendSuccess(res, await project.update(projectIdParamsSchema.parse(req.params).id, req.body));
    },
  );
  router.delete(detail, ...remove, validateRequest(params), async (req, res) => {
    await project.remove(projectIdParamsSchema.parse(req.params).id);
    sendNoContent(res);
  });
  router.get(translations, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await project.translations(projectIdParamsSchema.parse(req.params).id));
  });
  router.get(translation, ...read, validateRequest(localized), async (req, res) => {
    sendSuccess(
      res,
      await project.translation(projectTranslationParamsSchema.parse(req.params).id),
    );
  });
  router.put(
    translation,
    ...update,
    validateRequest({ ...localized, body: projectTranslationInputSchema }),
    async (req, res) => {
      sendSuccess(
        res,
        await project.putTranslation(projectTranslationParamsSchema.parse(req.params).id, req.body),
      );
    },
  );
  router.delete(translation, ...update, validateRequest(localized), async (req, res) => {
    await project.removeTranslation(projectTranslationParamsSchema.parse(req.params).id);
    sendNoContent(res);
  });
  router.get(media, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await project.media(projectIdParamsSchema.parse(req.params).id));
  });
  router.patch(
    media,
    ...update,
    validateRequest({ ...params, body: projectMediaSchema }),
    async (req, res) => {
      sendSuccess(
        res,
        await project.setMedia(projectIdParamsSchema.parse(req.params).id, req.body),
      );
    },
  );
  return router;
}
