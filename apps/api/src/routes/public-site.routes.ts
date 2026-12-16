import { Router, type RequestHandler } from "express";
import { siteLocaleSchema } from "@corporate-web/contracts";
import { prisma } from "../lib/prisma.js";
import { enforceLimit } from "../controllers/auth.controller.js";
import { consumePublicSiteRequests } from "../lib/login-rate-limit.js";
import {
  resolvePublicSite,
  readPublicBranding,
} from "../modules/site-configuration/public-site.repository.js";
import { sendSuccess } from "../utils/api-response.js";
import { AppError } from "../utils/app-error.js";
export function createPublicSiteRouter(): Router {
  const router = Router();
  const limit: RequestHandler = async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    enforceLimit(
      res,
      await consumePublicSiteRequests(req.ip ?? req.socket.remoteAddress ?? "unknown"),
    );
    next();
  };
  router.get("/public/site-configuration/:locale", limit, async (req, res) => {
    const locale = siteLocaleSchema.safeParse(req.params.locale);
    if (!locale.success) throw new AppError("Locale not found", 404, "NOT_FOUND");
    sendSuccess(res, await resolvePublicSite(prisma, locale.data));
  });
  router.get("/public/branding/:kind", limit, async (req, res) => {
    const kind = req.params.kind;
    if (kind !== "logo" && kind !== "favicon")
      throw new AppError("Branding not found", 404, "NOT_FOUND");
    const bytes = await readPublicBranding(kind);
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
