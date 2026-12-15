import { Router, type RequestHandler } from "express";
import {
  createBlogCategorySchema,
  blogIdParamsSchema,
  blogTaxonomyListQuerySchema,
  blogCategoryTranslationInputSchema,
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
import { consumeBlogCategoryRequests } from "../lib/login-rate-limit.js";
import { prisma } from "../lib/prisma.js";
import { BlogCategoryRepository } from "../modules/blog/blog-category.repository.js";
import { BlogCategoryManagementService } from "../modules/blog/blog-category.service.js";
import { sendCreated, sendNoContent, sendPaginated, sendSuccess } from "../utils/api-response.js";

export function createBlogCategoryRouter(): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(
    new SessionManagementService(new PrismaSessionManagementRepository()),
  );
  const blogCategory = new BlogCategoryManagementService(new BlogCategoryRepository(prisma));
  const limit: RequestHandler = async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    enforceLimit(
      res,
      await consumeBlogCategoryRequests(
        req.ip ?? req.socket.remoteAddress ?? "unknown",
        getAuthentication(res).user.id,
        req.method !== "GET" && req.method !== "HEAD",
      ),
    );
    next();
  };
  const read = [authenticate, requirePermissions("blog-categories:read"), limit];
  const create = [authenticate, requirePermissions("blog-categories:create"), limit];
  const update = [authenticate, requirePermissions("blog-categories:update"), limit];
  const remove = [authenticate, requirePermissions("blog-categories:delete"), limit];
  const base = "/admin/blog-categories";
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
      sendPaginated(res, await blogCategory.list(req.query));
    },
  );
  router.post(
    base,
    ...create,
    validateRequest({ body: createBlogCategorySchema }),
    async (req, res) => {
      sendCreated(res, await blogCategory.create(req.body));
    },
  );
  router.get(detail, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await blogCategory.detail(blogIdParamsSchema.parse(req.params).id));
  });
  router.patch(
    detail,
    ...update,
    validateRequest({ ...params, body: updateBlogTaxonomySchema }),
    async (req, res) => {
      sendSuccess(
        res,
        await blogCategory.update(blogIdParamsSchema.parse(req.params).id, req.body),
      );
    },
  );
  router.delete(detail, ...remove, validateRequest(params), async (req, res) => {
    await blogCategory.remove(blogIdParamsSchema.parse(req.params).id);
    sendNoContent(res);
  });
  router.get(translations, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await blogCategory.translations(blogIdParamsSchema.parse(req.params).id));
  });
  router.get(translation, ...read, validateRequest(localized), async (req, res) => {
    sendSuccess(
      res,
      await blogCategory.translation(blogTranslationParamsSchema.parse(req.params).id),
    );
  });
  router.put(
    translation,
    ...update,
    validateRequest({ ...localized, body: blogCategoryTranslationInputSchema }),
    async (req, res) => {
      sendSuccess(
        res,
        await blogCategory.putTranslation(
          blogTranslationParamsSchema.parse(req.params).id,
          req.body,
        ),
      );
    },
  );
  router.delete(translation, ...update, validateRequest(localized), async (req, res) => {
    await blogCategory.removeTranslation(blogTranslationParamsSchema.parse(req.params).id);
    sendNoContent(res);
  });
  return router;
}
