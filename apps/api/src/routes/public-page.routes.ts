import { Router, type RequestHandler } from "express";
import { listPublicPageSitemap } from "../modules/localization/public-page-sitemap.repository.js";
import { sendSuccess } from "../utils/api-response.js";
import { AppError } from "../utils/app-error.js";
import { prisma } from "../lib/prisma.js";
import { consumePublicPageRequests } from "../lib/login-rate-limit.js";
import { enforceLimit } from "../controllers/auth.controller.js";
import { PublicPageRepository } from "../modules/localization/public-page.repository.js";
import { createPublicPageController } from "../controllers/public-page.controller.js";

import { readPublicPageMedia } from "../modules/localization/public-page-media.service.js";

export function createPublicPageRouter(): Router {
  const router = Router();

  const limit: RequestHandler = async (req, res, next) => {
    res.set("Cache-Control", "no-store");

    enforceLimit(
      res,
      await consumePublicPageRequests(req.ip ?? req.socket.remoteAddress ?? "unknown"),
    );

    next();
  };

  router.get("/public/page-sitemap", limit, async (req, res) => {
    if (Object.keys(req.query).length)
      throw new AppError("Unexpected query parameters", 400, "VALIDATION_ERROR");
    res.set("Cache-Control", "no-store");
    sendSuccess(res, await listPublicPageSitemap(prisma));
  });

  router.get(
    "/public/pages/:locale/:slug",
    limit,
    createPublicPageController(new PublicPageRepository(prisma)),
  );

  router.get("/public/pages/:locale/:slug/media/:mediaId", limit, async (req, res) => {
    const bytes = await readPublicPageMedia(req.params);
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
