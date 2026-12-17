import { Router } from "express";
import {
  analyticsReportQuerySchema,
  type AnalyticsReport,
  type AnalyticsReportQuery,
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
import { consumeAnalyticsReportRequests } from "../lib/login-rate-limit.js";
import { prisma } from "../lib/prisma.js";
import { getAnalyticsReport } from "../modules/analytics/analytics-report.js";
import { sendSuccess } from "../utils/api-response.js";

export interface AnalyticsReportRouteDependencies {
  auth: Pick<SessionManagementService, "authenticate">;
  report: (query: AnalyticsReportQuery) => Promise<AnalyticsReport>;
  limit: typeof consumeAnalyticsReportRequests;
}
export function createAnalyticsReportRouter(
  deps: AnalyticsReportRouteDependencies = {
    auth: new SessionManagementService(new PrismaSessionManagementRepository()),
    report: (query) => getAnalyticsReport(prisma, query),
    limit: consumeAnalyticsReportRequests,
  },
): Router {
  const router = Router();
  router.get(
    "/admin/analytics/report",
    (_req, res, next) => {
      res.set("Cache-Control", "private, no-store");
      next();
    },
    createAuthenticateMiddleware(deps.auth),
    requirePermissions("analytics:read"),
    async (req, res, next) => {
      res.set("Cache-Control", "private, no-store");
      enforceLimit(
        res,
        await deps.limit(
          req.ip ?? req.socket.remoteAddress ?? "unknown",
          getAuthentication(res).user.id,
        ),
      );
      next();
    },
    validateRequest({ query: analyticsReportQuerySchema }),
    async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      sendSuccess(res, await deps.report(analyticsReportQuerySchema.parse(req.query)));
    },
  );
  return router;
}
