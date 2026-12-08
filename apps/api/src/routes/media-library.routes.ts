import { requestMediaDeletion } from "../modules/media/media-deletion.js";
import { Router, type RequestHandler } from "express";
import {
  mediaIdParamsSchema,
  mediaListQuerySchema,
  mediaMetadataRequestSchema,
  mediaPreviewQuerySchema,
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
import { consumeMediaLibrary } from "../lib/login-rate-limit.js";
import {
  getMedia,
  getMediaPreview,
  listMedia,
  updateMediaMetadata,
} from "../modules/media/media-library.service.js";
import { sendPaginated, sendSuccess } from "../utils/api-response.js";
export function createMediaLibraryRouter(): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(
    new SessionManagementService(new PrismaSessionManagementRepository()),
  );
  const limit: RequestHandler = async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    enforceLimit(
      res,
      await consumeMediaLibrary(
        req.ip ?? req.socket.remoteAddress ?? "unknown",
        getAuthentication(res).user.id,
      ),
    );
    next();
  };
  router.get(
    "/admin/media",
    authenticate,
    requirePermissions("media:read"),
    limit,
    validateRequest({ query: mediaListQuerySchema }),
    async (req, res) => {
      sendPaginated(res, await listMedia(req.query));
    },
  );
  router.get(
    "/admin/media/:id",
    authenticate,
    requirePermissions("media:read"),
    limit,
    validateRequest({ params: mediaIdParamsSchema }),
    async (req, res) => {
      sendSuccess(res, await getMedia(mediaIdParamsSchema.parse(req.params).id));
    },
  );
  router.patch(
    "/admin/media/:id",
    authenticate,
    requirePermissions("media:update"),
    limit,
    validateRequest({ params: mediaIdParamsSchema, body: mediaMetadataRequestSchema }),
    async (req, res) => {
      sendSuccess(
        res,
        await updateMediaMetadata(mediaIdParamsSchema.parse(req.params).id, req.body),
      );
    },
  );
  router.get(
    "/admin/media/:id/preview",
    authenticate,
    requirePermissions("media:read"),
    limit,
    validateRequest({ params: mediaIdParamsSchema, query: mediaPreviewQuerySchema }),
    async (req, res) => {
      sendSuccess(
        res,
        await getMediaPreview(
          mediaIdParamsSchema.parse(req.params).id,
          mediaPreviewQuerySchema.parse(req.query).variant,
        ),
      );
    },
  );
  router.delete(
    "/admin/media/:id",
    authenticate,
    requirePermissions("media:delete"),
    limit,
    validateRequest({ params: mediaIdParamsSchema }),
    async (req, res) => {
      const data = await requestMediaDeletion(mediaIdParamsSchema.parse(req.params).id);
      res.status(202).json({ success: true, data });
    },
  );
  return router;
}
