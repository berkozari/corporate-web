import { Router, type RequestHandler } from "express";
import {
  publicBlogListQuerySchema,
  publicBlogParamsSchema,
  publicBlogMediaParamsSchema,
} from "@corporate-web/contracts";
import { prisma } from "../lib/prisma.js";
import { consumePublicBlogRequests } from "../lib/login-rate-limit.js";
import { enforceLimit } from "../controllers/auth.controller.js";
import { PublicBlogRepository } from "../modules/blog/public-blog.repository.js";
import { readAuthorizedPublicImage } from "../modules/media/public-image-delivery.js";
import { AppError } from "../utils/app-error.js";
import { sendSuccess } from "../utils/api-response.js";
const missing = () => new AppError("Blog content not found", 404, "NOT_FOUND");
export function createPublicBlogRouter(): Router {
  const router = Router();
  const repository = new PublicBlogRepository(prisma);
  const limit: RequestHandler = async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    enforceLimit(
      res,
      await consumePublicBlogRequests(req.ip ?? req.socket.remoteAddress ?? "unknown"),
    );
    next();
  };
  router.get("/public/blog", limit, async (req, res) => {
    sendSuccess(res, await repository.list(publicBlogListQuerySchema.parse(req.query)));
  });
  router.get("/public/blog/:locale/:slug", limit, async (req, res) => {
    const params = publicBlogParamsSchema.safeParse(req.params);
    if (!params.success) throw missing();
    const item = await repository.detail(params.data);
    if (!item) throw missing();
    sendSuccess(res, item);
  });
  router.get("/public/blog/:locale/:slug/media/:mediaId", limit, async (req, res) => {
    const params = publicBlogMediaParamsSchema.safeParse(req.params);
    if (!params.success) throw missing();
    const { locale, slug, mediaId } = params.data;
    const id = mediaId.toLowerCase();
    if (!(await repository.allowsMedia(locale, slug, id))) throw missing();
    const bytes = await readAuthorizedPublicImage(id);
    res.set({
      "Content-Type": "image/webp",
      "Content-Length": String(bytes.length),
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store, max-age=0",
    });
    res.status(200).end(bytes);
  });
  return router;
}
