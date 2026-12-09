import { Router, type RequestHandler } from "express";
import { prisma } from "../lib/prisma.js";
import { consumePublicPageRequests } from "../lib/login-rate-limit.js";
import { enforceLimit } from "../controllers/auth.controller.js";
import { PublicPageRepository } from "../modules/localization/public-page.repository.js";
import { createPublicPageController } from "../controllers/public-page.controller.js";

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

  router.get(
    "/public/pages/:locale/:slug",
    limit,
    createPublicPageController(new PublicPageRepository(prisma)),
  );

  return router;
}
