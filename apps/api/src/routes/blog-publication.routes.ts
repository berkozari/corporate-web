import { Router, type RequestHandler } from "express";
import { blogIdParamsSchema, blogPublicationCommandSchema } from "@corporate-web/contracts";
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
import { BlogPublicationService } from "../modules/blog/blog-publication.service.js";
import { sendSuccess } from "../utils/api-response.js";

export function createBlogPublicationRouter(): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(
    new SessionManagementService(new PrismaSessionManagementRepository()),
  );
  const service = new BlogPublicationService(prisma);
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
  const path = "/admin/blog-posts/:id/publication";
  const params = { params: blogIdParamsSchema };
  router.get(
    path,
    authenticate,
    requirePermissions("blog-posts:read", "blog-posts:publish"),
    limit,
    validateRequest(params),
    async (req, res) => {
      sendSuccess(res, await service.get(blogIdParamsSchema.parse(req.params).id));
    },
  );
  router.post(
    path,
    authenticate,
    requirePermissions("blog-posts:update", "blog-posts:publish"),
    limit,
    validateRequest({ ...params, body: blogPublicationCommandSchema }),
    async (req, res) => {
      sendSuccess(
        res,
        await service.command(
          blogIdParamsSchema.parse(req.params).id,
          getAuthentication(res).user.id,
          req.body,
        ),
      );
    },
  );
  return router;
}
