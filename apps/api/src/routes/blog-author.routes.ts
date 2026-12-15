import { Router, type RequestHandler } from "express";
import {
  createBlogAuthorSchema,
  blogIdParamsSchema,
  blogAuthorListQuerySchema,
  blogAuthorMediaSchema,
  updateBlogAuthorSchema,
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
import { consumeBlogAuthorRequests } from "../lib/login-rate-limit.js";
import { prisma } from "../lib/prisma.js";
import { BlogAuthorRepository } from "../modules/blog/blog-author.repository.js";
import { BlogAuthorManagementService } from "../modules/blog/blog-author.service.js";
import { sendCreated, sendNoContent, sendPaginated, sendSuccess } from "../utils/api-response.js";

export function createBlogAuthorRouter(): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(
    new SessionManagementService(new PrismaSessionManagementRepository()),
  );
  const blogAuthor = new BlogAuthorManagementService(new BlogAuthorRepository(prisma));
  const limit: RequestHandler = async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    enforceLimit(
      res,
      await consumeBlogAuthorRequests(
        req.ip ?? req.socket.remoteAddress ?? "unknown",
        getAuthentication(res).user.id,
        req.method !== "GET" && req.method !== "HEAD",
      ),
    );
    next();
  };
  const read = [authenticate, requirePermissions("blog-authors:read"), limit];
  const create = [authenticate, requirePermissions("blog-authors:create"), limit];
  const update = [authenticate, requirePermissions("blog-authors:update"), limit];
  const remove = [authenticate, requirePermissions("blog-authors:delete"), limit];
  const base = "/admin/blog-authors";
  const detail = `${base}/:id`;
  const media = `${detail}/media`;
  const params = { params: blogIdParamsSchema };
  router.get(
    base,
    ...read,
    validateRequest({ query: blogAuthorListQuerySchema }),
    async (req, res) => {
      sendPaginated(res, await blogAuthor.list(req.query));
    },
  );
  router.post(
    base,
    ...create,
    validateRequest({ body: createBlogAuthorSchema }),
    async (req, res) => {
      sendCreated(res, await blogAuthor.create(req.body));
    },
  );
  router.get(detail, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await blogAuthor.detail(blogIdParamsSchema.parse(req.params).id));
  });
  router.patch(
    detail,
    ...update,
    validateRequest({ ...params, body: updateBlogAuthorSchema }),
    async (req, res) => {
      sendSuccess(res, await blogAuthor.update(blogIdParamsSchema.parse(req.params).id, req.body));
    },
  );
  router.delete(detail, ...remove, validateRequest(params), async (req, res) => {
    await blogAuthor.remove(blogIdParamsSchema.parse(req.params).id);
    sendNoContent(res);
  });
  router.get(media, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await blogAuthor.media(blogIdParamsSchema.parse(req.params).id));
  });
  router.patch(
    media,
    ...update,
    validateRequest({ ...params, body: blogAuthorMediaSchema }),
    async (req, res) => {
      sendSuccess(
        res,
        await blogAuthor.setMedia(blogIdParamsSchema.parse(req.params).id, req.body),
      );
    },
  );
  return router;
}
