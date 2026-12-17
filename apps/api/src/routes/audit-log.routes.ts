import { Router } from "express";
import type { AuditLog, PaginatedResult } from "@corporate-web/contracts";
import {
  createAuthenticateMiddleware,
  getAuthentication,
} from "../middlewares/authenticate.middleware.js";
import { requirePermissions } from "../middlewares/authorize.middleware.js";
import { validateRequest } from "../middlewares/validate-request.middleware.js";
import { PrismaSessionManagementRepository } from "../repositories/session-management.repository.js";
import { SessionManagementService } from "../services/session-management.service.js";
import { enforceLimit } from "../controllers/auth.controller.js";
import { consumeAuditLogRequests } from "../lib/login-rate-limit.js";
import { prisma } from "../lib/prisma.js";
import {
  auditListQuerySchema,
  listAuditLogs,
  type AuditListQuery,
} from "../modules/audit/audit.repository.js";
import { sendPaginated } from "../utils/api-response.js";

export interface AuditRouteDependencies {
  auth: Pick<SessionManagementService, "authenticate">;
  list: (query: AuditListQuery) => Promise<PaginatedResult<AuditLog>>;
  limit: typeof consumeAuditLogRequests;
}
export function createAuditLogRouter(
  deps: AuditRouteDependencies = {
    auth: new SessionManagementService(new PrismaSessionManagementRepository()),
    list: (query) => listAuditLogs(prisma, query),
    limit: consumeAuditLogRequests,
  },
): Router {
  const router = Router();
  router.get(
    "/admin/audit-logs",
    (_req, res, next) => {
      res.set("Cache-Control", "private, no-store");
      next();
    },
    createAuthenticateMiddleware(deps.auth),
    requirePermissions("audit-logs:read"),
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
    validateRequest({ query: auditListQuerySchema }),
    async (req, res) => {
      sendPaginated(res, await deps.list(auditListQuerySchema.parse(req.query)));
    },
  );
  return router;
}
