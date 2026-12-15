import { Router, type RequestHandler } from "express";
import { blogIdParamsSchema, replaceBlogPostRelationshipsSchema } from "@corporate-web/contracts";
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
import { BlogRelationshipsRepository } from "../modules/blog/blog-relationships.repository.js";
import { BlogRelationshipsService } from "../modules/blog/blog-relationships.service.js";
import { sendSuccess } from "../utils/api-response.js";
export function createBlogRelationshipsRouter(): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(
    new SessionManagementService(new PrismaSessionManagementRepository()),
  );
  const service = new BlogRelationshipsService(new BlogRelationshipsRepository(prisma));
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
  const path = "/admin/blog-posts/:id/relationships";
  const params = { params: blogIdParamsSchema };
  router.get(
    path,
    authenticate,
    requirePermissions("blog-posts:read", "blog-categories:read", "blog-tags:read"),
    limit,
    validateRequest(params),
    async (req, res) => {
      sendSuccess(res, await service.get(blogIdParamsSchema.parse(req.params).id));
    },
  );
  router.put(
    path,
    authenticate,
    requirePermissions("blog-posts:update", "blog-categories:read", "blog-tags:read"),
    limit,
    validateRequest({ ...params, body: replaceBlogPostRelationshipsSchema }),
    async (req, res) => {
      sendSuccess(res, await service.replace(blogIdParamsSchema.parse(req.params).id, req.body));
    },
  );
  return router;
}
