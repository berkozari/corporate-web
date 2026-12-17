import express, { Router } from "express";
import { analyticsIngestSchema } from "@corporate-web/contracts";
import { prisma } from "../lib/prisma.js";
import { env } from "../config/env.js";
import { enforceLimit } from "../controllers/auth.controller.js";
import { consumePublicAnalyticsRequests } from "../lib/login-rate-limit.js";
import {
  analyticsDependencies,
  collectAnalytics,
  type AnalyticsDependencies,
} from "../modules/analytics/analytics.service.js";
import { AppError } from "../utils/app-error.js";

export function createPublicAnalyticsRouter(
  deps: AnalyticsDependencies = analyticsDependencies(prisma),
  limit = consumePublicAnalyticsRequests,
): Router {
  const router = Router();
  const path = "/public/analytics/events";
  router.post(
    path,
    async (req, res, next) => {
      res.set("Cache-Control", "no-store");
      const origin = req.get("origin");
      if (origin && !env.CORS_ORIGINS.includes(origin))
        throw new AppError("Origin forbidden", 403, "ANALYTICS_ORIGIN_FORBIDDEN");
      enforceLimit(res, await limit(req.ip ?? req.socket.remoteAddress ?? "unknown"));
      if (Object.keys(req.query).length)
        throw new AppError("Unexpected query", 400, "VALIDATION_ERROR");
      if (
        !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.get("content-type") ?? "") ||
        (req.get("content-encoding") ?? "identity").toLowerCase() !== "identity"
      )
        throw new AppError("Expected JSON", 415, "UNSUPPORTED_MEDIA_TYPE");
      next();
    },
    express.json({ limit: "2kb", inflate: false, strict: true }),
    async (req, res) => {
      const { event, consent } = analyticsIngestSchema.parse(req.body);
      await collectAnalytics(deps, event, consent);
      res.status(204).end();
    },
  );
  return router;
}
