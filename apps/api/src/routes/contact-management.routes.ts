import { Router, type RequestHandler } from "express";
import { contactManagementIdParamsSchema } from "@corporate-web/contracts";
import {
  createAuthenticateMiddleware,
  getAuthentication,
} from "../middlewares/authenticate.middleware.js";
import { requirePermissions } from "../middlewares/authorize.middleware.js";
import { validateRequest } from "../middlewares/validate-request.middleware.js";
import { PrismaSessionManagementRepository } from "../repositories/session-management.repository.js";
import { SessionManagementService } from "../services/session-management.service.js";
import { enforceLimit } from "../controllers/auth.controller.js";
import { consumeContactManagementRequests } from "../lib/login-rate-limit.js";
import { prisma } from "../lib/prisma.js";
import { ContactManagementRepository } from "../modules/contact/contact-management.repository.js";
import { ContactManagementService } from "../modules/contact/contact-management.service.js";
import { sendCreated, sendPaginated, sendSuccess } from "../utils/api-response.js";

export function createContactManagementRouter(): Router {
  const router = Router();
  const base = "/admin/contact-submissions";
  const detail = `${base}/:id`;
  const authenticate = createAuthenticateMiddleware(
    new SessionManagementService(new PrismaSessionManagementRepository()),
  );
  const service = new ContactManagementService(new ContactManagementRepository(prisma));
  const limit: RequestHandler = async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    enforceLimit(
      res,
      await consumeContactManagementRequests(
        req.ip ?? req.socket.remoteAddress ?? "unknown",
        getAuthentication(res).user.id,
        req.method !== "GET" && req.method !== "HEAD",
      ),
    );
    next();
  };
  const read = [authenticate, requirePermissions("contact-submissions:read"), limit];
  const status = [
    authenticate,
    requirePermissions("contact-submissions:read", "contact-submissions:update-status"),
    limit,
  ];
  const note = [
    authenticate,
    requirePermissions("contact-submissions:read", "contact-submissions:add-note"),
    limit,
  ];
  const params = validateRequest({ params: contactManagementIdParamsSchema });
  const id = (value: unknown) => contactManagementIdParamsSchema.parse(value).id;
  router.use(base, (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  router.get(base, ...read, async (req, res) => {
    sendPaginated(res, await service.list(req.query));
  });
  router.get(detail, ...read, params, async (req, res) => {
    sendSuccess(res, await service.detail(id(req.params)));
  });
  router.patch(`${detail}/status`, ...status, params, async (req, res) => {
    sendSuccess(
      res,
      await service.changeStatus(id(req.params), getAuthentication(res).user.id, req.body),
    );
  });
  router.get(`${detail}/notes`, ...read, params, async (req, res) => {
    sendPaginated(res, await service.notes(id(req.params), req.query));
  });
  router.post(`${detail}/notes`, ...note, params, async (req, res) => {
    sendCreated(
      res,
      await service.addNote(id(req.params), getAuthentication(res).user.id, req.body),
    );
  });
  router.get(`${detail}/events`, ...read, params, async (req, res) => {
    sendPaginated(res, await service.events(id(req.params), req.query));
  });
  return router;
}
