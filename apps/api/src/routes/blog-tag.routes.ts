import { Router, type RequestHandler } from "express";
import {
  createBlogTagSchema,
  blogIdParamsSchema,
  blogTaxonomyListQuerySchema,
  blogTagTranslationInputSchema,
  blogTranslationParamsSchema,
  updateBlogTaxonomySchema,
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
import { consumeBlogTagRequests } from "../lib/login-rate-limit.js";
import { prisma } from "../lib/prisma.js";
import { BlogTagRepository } from "../modules/blog/blog-tag.repository.js";
import { BlogTagManagementService } from "../modules/blog/blog-tag.service.js";
import { sendCreated, sendNoContent, sendPaginated, sendSuccess } from "../utils/api-response.js";

export function createBlogTagRouter(): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(
    new SessionManagementService(new PrismaSessionManagementRepository()),
  );
  const blogTag = new BlogTagManagementService(new BlogTagRepository(prisma));
  const limit: RequestHandler = async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    enforceLimit(
      res,
      await consumeBlogTagRequests(
        req.ip ?? req.socket.remoteAddress ?? "unknown",
        getAuthentication(res).user.id,
        req.method !== "GET" && req.method !== "HEAD",
      ),
    );
    next();
  };
  const read = [authenticate, requirePermissions("blog-tags:read"), limit];
  const create = [authenticate, requirePermissions("blog-tags:create"), limit];
  const update = [authenticate, requirePermissions("blog-tags:update"), limit];
  const remove = [authenticate, requirePermissions("blog-tags:delete"), limit];
  const base = "/admin/blog-tags";
  const detail = `${base}/:id`;
  const translations = `${detail}/translations`;
  const translation = `${translations}/:locale`;
  const params = { params: blogIdParamsSchema };
  const localized = { params: blogTranslationParamsSchema };
  router.get(
    base,
    ...read,
    validateRequest({ query: blogTaxonomyListQuerySchema }),
    async (req, res) => {
      sendPaginated(res, await blogTag.list(req.query));
    },
  );
  router.post(base, ...create, validateRequest({ body: createBlogTagSchema }), async (req, res) => {
    sendCreated(res, await blogTag.create(req.body));
  });
  router.get(detail, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await blogTag.detail(blogIdParamsSchema.parse(req.params).id));
  });
  router.patch(
    detail,
    ...update,
    validateRequest({ ...params, body: updateBlogTaxonomySchema }),
    async (req, res) => {
      sendSuccess(res, await blogTag.update(blogIdParamsSchema.parse(req.params).id, req.body));
    },
  );
  router.delete(detail, ...remove, validateRequest(params), async (req, res) => {
    await blogTag.remove(blogIdParamsSchema.parse(req.params).id);
    sendNoContent(res);
  });
  router.get(translations, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await blogTag.translations(blogIdParamsSchema.parse(req.params).id));
  });
  router.get(translation, ...read, validateRequest(localized), async (req, res) => {
    sendSuccess(res, await blogTag.translation(blogTranslationParamsSchema.parse(req.params).id));
  });
  router.put(
    translation,
    ...update,
    validateRequest({ ...localized, body: blogTagTranslationInputSchema }),
    async (req, res) => {
      sendSuccess(
        res,
        await blogTag.putTranslation(blogTranslationParamsSchema.parse(req.params).id, req.body),
      );
    },
  );
  router.delete(translation, ...update, validateRequest(localized), async (req, res) => {
    await blogTag.removeTranslation(blogTranslationParamsSchema.parse(req.params).id);
    sendNoContent(res);
  });
  return router;
}
