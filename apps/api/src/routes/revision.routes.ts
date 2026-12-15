import { corporateImportSchema } from "@corporate-web/contracts";
import { hasPermission } from "../constants/permissions.js";
import { AppError } from "../utils/app-error.js";
import { importCorporateContent } from "../modules/corporate-content/corporate-publication.service.js";
import {
  revisionHistoryQuerySchema,
  revisionRestoreSchema,
  revisionArchiveSchema,
  revisionUnpublishSchema,
} from "@corporate-web/contracts";
import { revisionScheduleSchema } from "@corporate-web/contracts";
import { registerRevisionPreviewRoutes } from "./revision-preview.routes.js";
import { revisionPublishSchema } from "@corporate-web/contracts";
import type { Router, RequestHandler } from "express";
import {
  pageIdParamsSchema,
  pagePublicationBodySchema,
  revisionReplaceSchema,
  revisionTransitionSchema,
} from "@corporate-web/contracts";
import { getAuthentication } from "../middlewares/authenticate.middleware.js";
import { requirePermissions } from "../middlewares/authorize.middleware.js";
import { validateRequest } from "../middlewares/validate-request.middleware.js";
import { prisma } from "../lib/prisma.js";
import { sendSuccess, sendCreated } from "../utils/api-response.js";
import { RevisionService } from "../modules/publishing/revision.service.js";

export function registerRevisionRoutes(
  router: Router,
  authenticate: RequestHandler,
  limit: RequestHandler,
): void {
  const service = new RevisionService(prisma);
  registerRevisionPreviewRoutes(router, authenticate, limit);
  const path = "/admin/pages/:id/revisions/working";
  router.post(
    `${path}/import-corporate`,
    authenticate,
    requirePermissions("pages:update"),
    limit,
    validateRequest({ params: pageIdParamsSchema, body: corporateImportSchema }),
    async (req, res) => {
      const input = corporateImportSchema.parse(req.body);
      if (!hasPermission(getAuthentication(res).user.role, `${input.kind}:read`))
        throw new AppError("Insufficient permissions", 403, "FORBIDDEN");
      const { id } = pageIdParamsSchema.parse(req.params);
      sendSuccess(res, await importCorporateContent(prisma, id.toLowerCase(), input));
    },
  );
  const read: RequestHandler = async (req, res) => {
    const { id } = pageIdParamsSchema.parse(req.params);
    sendSuccess(res, await service.get(id.toLowerCase()));
  };
  const create: RequestHandler = async (req, res) => {
    const { id } = pageIdParamsSchema.parse(req.params);
    sendCreated(res, await service.create(id.toLowerCase(), getAuthentication(res).user.id));
  };
  const replace: RequestHandler = async (req, res) => {
    const { id } = pageIdParamsSchema.parse(req.params);
    sendSuccess(res, await service.replace(id.toLowerCase(), req.body));
  };
  const transition: RequestHandler = async (req, res) => {
    const { id } = pageIdParamsSchema.parse(req.params);
    sendSuccess(
      res,
      await service.transition(id.toLowerCase(), req.body, getAuthentication(res).user.id),
    );
  };
  router.get(
    path,
    authenticate,
    requirePermissions("pages:read"),
    limit,
    validateRequest({ params: pageIdParamsSchema }),
    read,
  );
  router.post(
    path,
    authenticate,
    requirePermissions("pages:update"),
    limit,
    validateRequest({ params: pageIdParamsSchema, body: pagePublicationBodySchema }),
    create,
  );
  router.put(
    path,
    authenticate,
    requirePermissions("pages:update"),
    limit,
    validateRequest({ params: pageIdParamsSchema, body: revisionReplaceSchema }),
    replace,
  );
  router.post(
    `${path}/transition`,
    authenticate,
    requirePermissions("pages:publish"),
    limit,
    validateRequest({ params: pageIdParamsSchema, body: revisionTransitionSchema }),
    transition,
  );

  router.get(
    "/admin/pages/:id/revisions/published/latest",
    authenticate,
    requirePermissions("pages:read"),
    limit,
    validateRequest({ params: pageIdParamsSchema }),
    async (req, res) => {
      const { id } = pageIdParamsSchema.parse(req.params);
      sendSuccess(res, await service.getLatestPublished(id.toLowerCase()));
    },
  );
  router.post(
    path + "/publish",
    authenticate,
    requirePermissions("pages:publish"),
    limit,
    validateRequest({ params: pageIdParamsSchema, body: revisionPublishSchema }),
    async (req, res) => {
      const { id } = pageIdParamsSchema.parse(req.params);
      sendSuccess(
        res,
        await service.publish(id.toLowerCase(), req.body, getAuthentication(res).user.id),
      );
    },
  );

  router.post(
    path + "/schedule",
    authenticate,
    requirePermissions("pages:publish"),
    limit,
    validateRequest({ params: pageIdParamsSchema, body: revisionScheduleSchema }),
    async (req, res) => {
      const { id } = pageIdParamsSchema.parse(req.params);
      sendSuccess(
        res,
        await service.schedule(id.toLowerCase(), req.body, getAuthentication(res).user.id),
      );
    },
  );
  router.post(
    path + "/cancel-schedule",
    authenticate,
    requirePermissions("pages:publish"),
    limit,
    validateRequest({ params: pageIdParamsSchema, body: revisionPublishSchema }),
    async (req, res) => {
      const { id } = pageIdParamsSchema.parse(req.params);
      sendSuccess(
        res,
        await service.cancelSchedule(id.toLowerCase(), req.body, getAuthentication(res).user.id),
      );
    },
  );
  router.get(
    path + "/execution",
    authenticate,
    requirePermissions("pages:read"),
    limit,
    validateRequest({ params: pageIdParamsSchema }),
    async (req, res) => {
      const { id } = pageIdParamsSchema.parse(req.params);
      sendSuccess(res, await service.getExecution(id.toLowerCase()));
    },
  );
  router.post(
    path + "/retry-schedule",
    authenticate,
    requirePermissions("pages:publish"),
    limit,
    validateRequest({ params: pageIdParamsSchema, body: revisionScheduleSchema }),
    async (req, res) => {
      const { id } = pageIdParamsSchema.parse(req.params);
      sendSuccess(
        res,
        await service.retrySchedule(id.toLowerCase(), req.body, getAuthentication(res).user.id),
      );
    },
  );
  router.get(
    "/admin/pages/:id/revisions/history",
    authenticate,
    requirePermissions("pages:read"),
    limit,
    validateRequest({ params: pageIdParamsSchema, query: revisionHistoryQuerySchema }),
    async (req, res) => {
      const { id } = pageIdParamsSchema.parse(req.params);
      sendSuccess(res, await service.history(id.toLowerCase(), req.query));
    },
  );
  router.post(
    "/admin/pages/:id/revisions/restore",
    authenticate,
    requirePermissions("pages:publish"),
    limit,
    validateRequest({ params: pageIdParamsSchema, body: revisionRestoreSchema }),
    async (req, res) => {
      const { id } = pageIdParamsSchema.parse(req.params);
      sendCreated(
        res,
        await service.restore(id.toLowerCase(), req.body, getAuthentication(res).user.id),
      );
    },
  );
  router.post(
    path + "/archive",
    authenticate,
    requirePermissions("pages:publish"),
    limit,
    validateRequest({ params: pageIdParamsSchema, body: revisionArchiveSchema }),
    async (req, res) => {
      const { id } = pageIdParamsSchema.parse(req.params);
      sendSuccess(
        res,
        await service.archive(id.toLowerCase(), req.body, getAuthentication(res).user.id),
      );
    },
  );
  router.post(
    "/admin/pages/:id/revisions/published/unpublish",
    authenticate,
    requirePermissions("pages:publish"),
    limit,
    validateRequest({ params: pageIdParamsSchema, body: revisionUnpublishSchema }),
    async (req, res) => {
      const { id } = pageIdParamsSchema.parse(req.params);
      sendSuccess(
        res,
        await service.unpublish(id.toLowerCase(), req.body, getAuthentication(res).user.id),
      );
    },
  );
}
