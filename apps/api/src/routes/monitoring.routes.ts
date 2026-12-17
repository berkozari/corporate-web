import { Router } from "express";
import type { MonitoringSnapshot } from "@corporate-web/contracts";
import { createAuthenticateMiddleware } from "../middlewares/authenticate.middleware.js";
import { requirePermissions } from "../middlewares/authorize.middleware.js";
import { PrismaSessionManagementRepository } from "../repositories/session-management.repository.js";
import { SessionManagementService } from "../services/session-management.service.js";
import { enforceLimit } from "../controllers/auth.controller.js";
import { getMonitoringSnapshot } from "../modules/monitoring/monitoring.service.js";
import { sendSuccess } from "../utils/api-response.js";
import { AppError } from "../utils/app-error.js";
// Bounded process-local global limiter independent of Redis health. No actor/IP storage.
export function createMonitoringLimiter(now = Date.now) {
  let until = 0,
    used = 0;
  return () => {
    const time = now();
    if (time >= until) {
      until = time + 60_000;
      used = 0;
    }
    if (used >= 120) return Math.max(1, Math.ceil((until - time) / 1000));
    used++;
    return 0;
  };
}
const limit = createMonitoringLimiter();
export interface MonitoringRouteDependencies {
  auth: Pick<SessionManagementService, "authenticate">;
  snapshot: () => Promise<MonitoringSnapshot>;
  limit: () => number;
}
export function createMonitoringRouter(
  deps: MonitoringRouteDependencies = {
    auth: new SessionManagementService(new PrismaSessionManagementRepository()),
    snapshot: getMonitoringSnapshot,
    limit,
  },
): Router {
  const router = Router();
  router.get(
    "/admin/monitoring",
    (_req, res, next) => {
      res.set("Cache-Control", "private, no-store");
      next();
    },
    createAuthenticateMiddleware(deps.auth),
    (_req, res, next) => {
      res.set("Cache-Control", "private, no-store");
      next();
    },
    requirePermissions("monitoring:read"),
    async (req, res) => {
      // Existing authentication must still succeed, even when a dependency is unhealthy.
      enforceLimit(res, deps.limit());
      if (Object.keys(req.query).length)
        throw new AppError("Unexpected query parameters", 400, "VALIDATION_ERROR");
      sendSuccess(res, await deps.snapshot());
    },
  );
  return router;
}
