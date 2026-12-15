import { AppError } from "../utils/app-error.js";
import { Router, type RequestHandler } from "express";
import {
  createBlogPostSchema,
  blogIdParamsSchema,
  blogPostListQuerySchema,
  blogPostMediaSchema,
  blogPostTranslationInputSchema,
  blogTranslationParamsSchema,
  updateBlogPostSchema,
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
import { consumeBlogPostRequests } from "../lib/login-rate-limit.js";
import { prisma } from "../lib/prisma.js";
import { BlogPostRepository } from "../modules/blog/blog-post.repository.js";
import { BlogPostManagementService } from "../modules/blog/blog-post.service.js";
import { sendCreated, sendNoContent, sendPaginated, sendSuccess } from "../utils/api-response.js";

// Bound nesting and aggregate nodes before recursive Zod JSON validation.
const boundedBody: RequestHandler = (req, _res, next) => {
  const stack: { value: unknown; depth: number }[] = [{ value: req.body, depth: 0 }];
  let visited = 0;
  while (stack.length) {
    const item = stack.pop();
    if (!item) break;
    if (++visited > 20_000 || item.depth > 32)
      throw new AppError("Blog document exceeds structural limits", 400, "VALIDATION_ERROR");
    if (item.value !== null && typeof item.value === "object") {
      for (const value of Object.values(item.value)) stack.push({ value, depth: item.depth + 1 });
      if (stack.length + visited > 20_000)
        throw new AppError("Blog document exceeds structural limits", 400, "VALIDATION_ERROR");
    }
  }
  next();
};
export function createBlogPostRouter(): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(
    new SessionManagementService(new PrismaSessionManagementRepository()),
  );
  const blogPost = new BlogPostManagementService(new BlogPostRepository(prisma));
  const limit: RequestHandler = async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    enforceLimit(
      res,
      await consumeBlogPostRequests(
        req.ip ?? req.socket.remoteAddress ?? "unknown",
        getAuthentication(res).user.id,
        req.method !== "GET" && req.method !== "HEAD",
      ),
    );
    next();
  };
  const read = [authenticate, requirePermissions("blog-posts:read"), limit];
  const create = [authenticate, requirePermissions("blog-posts:create"), limit];
  const update = [authenticate, requirePermissions("blog-posts:update"), limit];
  const remove = [authenticate, requirePermissions("blog-posts:delete"), limit];
  const base = "/admin/blog-posts";
  const detail = `${base}/:id`;
  const translations = `${detail}/translations`;
  const translation = `${translations}/:locale`;
  const media = `${detail}/media`;
  const params = { params: blogIdParamsSchema };
  const localized = { params: blogTranslationParamsSchema };
  router.get(
    base,
    ...read,
    validateRequest({ query: blogPostListQuerySchema }),
    async (req, res) => {
      sendPaginated(res, await blogPost.list(req.query));
    },
  );
  router.post(
    base,
    ...create,
    boundedBody,
    validateRequest({ body: createBlogPostSchema }),
    async (req, res) => {
      sendCreated(res, await blogPost.create(req.body));
    },
  );
  router.get(detail, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await blogPost.detail(blogIdParamsSchema.parse(req.params).id));
  });
  router.patch(
    detail,
    ...update,
    boundedBody,
    validateRequest({ ...params, body: updateBlogPostSchema }),
    async (req, res) => {
      sendSuccess(res, await blogPost.update(blogIdParamsSchema.parse(req.params).id, req.body));
    },
  );
  router.delete(detail, ...remove, validateRequest(params), async (req, res) => {
    await blogPost.remove(blogIdParamsSchema.parse(req.params).id);
    sendNoContent(res);
  });
  router.get(translations, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await blogPost.translations(blogIdParamsSchema.parse(req.params).id));
  });
  router.get(translation, ...read, validateRequest(localized), async (req, res) => {
    sendSuccess(res, await blogPost.translation(blogTranslationParamsSchema.parse(req.params).id));
  });
  router.put(
    translation,
    ...update,
    boundedBody,
    validateRequest({ ...localized, body: blogPostTranslationInputSchema }),
    async (req, res) => {
      sendSuccess(
        res,
        await blogPost.putTranslation(blogTranslationParamsSchema.parse(req.params).id, req.body),
      );
    },
  );
  router.delete(translation, ...update, validateRequest(localized), async (req, res) => {
    await blogPost.removeTranslation(blogTranslationParamsSchema.parse(req.params).id);
    sendNoContent(res);
  });
  router.get(media, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await blogPost.media(blogIdParamsSchema.parse(req.params).id));
  });
  router.patch(
    media,
    ...update,
    boundedBody,
    validateRequest({ ...params, body: blogPostMediaSchema }),
    async (req, res) => {
      sendSuccess(res, await blogPost.setMedia(blogIdParamsSchema.parse(req.params).id, req.body));
    },
  );
  return router;
}
