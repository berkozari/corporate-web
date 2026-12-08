import { Router, type RequestHandler } from "express";
import { z } from "zod";
import {
  createAuthenticateMiddleware,
  getAuthentication,
} from "../middlewares/authenticate.middleware.js";
import { requirePermissions } from "../middlewares/authorize.middleware.js";
import { validateRequest } from "../middlewares/validate-request.middleware.js";
import { PrismaSessionManagementRepository } from "../repositories/session-management.repository.js";
import { SessionManagementService } from "../services/session-management.service.js";
import { enforceLimit } from "../controllers/auth.controller.js";
import { consumeMediaUpload } from "../lib/login-rate-limit.js";
import { createUploadSchema } from "../modules/media/upload-validation.js";
import { initiateUpload, completeUpload } from "../modules/media/upload.service.js";
import { sendCreated, sendSuccess } from "../utils/api-response.js";
const params = z.strictObject({ id: z.uuid() });
export function createMediaUploadRouter(): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(
    new SessionManagementService(new PrismaSessionManagementRepository()),
  );
  const limit: RequestHandler = async (req, res, next) => {
    enforceLimit(
      res,
      await consumeMediaUpload(
        req.ip ?? req.socket.remoteAddress ?? "unknown",
        getAuthentication(res).user.id,
      ),
    );
    next();
  };
  router.post(
    "/admin/media/uploads",
    authenticate,
    requirePermissions("media:upload"),
    limit,
    validateRequest({ body: createUploadSchema }),
    async (req, res) => {
      sendCreated(
        res,
        await initiateUpload(getAuthentication(res).user.id, createUploadSchema.parse(req.body)),
      );
    },
  );
  router.post(
    "/admin/media/uploads/:id/complete",
    authenticate,
    requirePermissions("media:upload"),
    limit,
    validateRequest({ params }),
    async (req, res) => {
      sendSuccess(
        res,
        await completeUpload(getAuthentication(res).user.id, params.parse(req.params).id),
      );
    },
  );
  return router;
}
