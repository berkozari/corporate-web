import { Router, type RequestHandler } from "express";
import { enforceLimit } from "../controllers/auth.controller.js";
import {
  createSystemSettingController,
  settingParamsSchema,
  type SettingsOperations,
} from "../controllers/system-setting.controller.js";
import { createAuthenticateMiddleware } from "../middlewares/authenticate.middleware.js";
import { requirePermissions } from "../middlewares/authorize.middleware.js";
import { validateRequest } from "../middlewares/validate-request.middleware.js";
import { systemSettingService } from "../modules/system-setting.module.js";
import { consumeSettingsMutation } from "../lib/login-rate-limit.js";
import { PrismaSessionManagementRepository } from "../repositories/session-management.repository.js";
import { SessionManagementService } from "../services/session-management.service.js";
import {
  createSystemSettingSchema,
  updateSystemSettingSchema,
  systemSettingPaginationSchema,
} from "../schemas/system-setting.schema.js";
import { AppError } from "../utils/app-error.js";

export interface SettingsRouteDependencies {
  auth: Pick<SessionManagementService, "authenticate">;
  settings: SettingsOperations;
  limit: typeof consumeSettingsMutation;
}
function defaults(): SettingsRouteDependencies {
  return {
    auth: new SessionManagementService(new PrismaSessionManagementRepository()),
    settings: systemSettingService,
    limit: consumeSettingsMutation,
  };
}

export function createSystemSettingRouter(deps: SettingsRouteDependencies = defaults()): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(deps.auth);
  const controller = createSystemSettingController(deps.settings);
  const jsonOnly: RequestHandler = (req, _res, next) => {
    if (!req.is("application/json"))
      throw new AppError("Expected application/json", 415, "UNSUPPORTED_MEDIA_TYPE");
    next();
  };
  const limit: RequestHandler = async (req, res, next) => {
    enforceLimit(res, await deps.limit(req.ip ?? req.socket.remoteAddress ?? "unknown"));
    next();
  };
  router.use(authenticate);
  router.get(
    "/",
    requirePermissions("settings:read"),
    validateRequest({ query: systemSettingPaginationSchema }),
    controller.list,
  );
  router.get(
    "/:key",
    requirePermissions("settings:read"),
    validateRequest({ params: settingParamsSchema }),
    controller.get,
  );
  router.post(
    "/",
    requirePermissions("settings:create"),
    limit,
    jsonOnly,
    validateRequest({ body: createSystemSettingSchema }),
    controller.create,
  );
  router.patch(
    "/:key",
    requirePermissions("settings:update"),
    limit,
    jsonOnly,
    validateRequest({ params: settingParamsSchema, body: updateSystemSettingSchema }),
    controller.update,
  );
  router.delete(
    "/:key",
    requirePermissions("settings:delete"),
    limit,
    validateRequest({ params: settingParamsSchema }),
    controller.remove,
  );
  return router;
}
