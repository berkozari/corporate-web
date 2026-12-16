import { Router, type RequestHandler } from "express";
import {
  createJobOpeningSchema,
  replaceJobOpeningSchema,
  replaceJobOpeningTranslationSchema,
  jobOpeningVersionSchema,
  jobOpeningStatusCommandSchema,
  jobOpeningIdParamsSchema,
  jobOpeningAdminListQuerySchema,
  publicJobOpeningListQuerySchema,
  publicJobOpeningParamsSchema,
} from "@corporate-web/contracts";
import {
  createAuthenticateMiddleware,
  getAuthentication,
} from "../middlewares/authenticate.middleware.js";
import { requirePermissions } from "../middlewares/authorize.middleware.js";
import { PrismaSessionManagementRepository } from "../repositories/session-management.repository.js";
import { SessionManagementService } from "../services/session-management.service.js";
import { enforceLimit } from "../controllers/auth.controller.js";
import {
  consumeJobOpeningManagementRequests,
  consumePublicJobOpeningRequests,
} from "../lib/login-rate-limit.js";
import { prisma } from "../lib/prisma.js";
import { JobOpeningRepository } from "../modules/career/job-opening.repository.js";
import { sendCreated, sendNoContent, sendPaginated, sendSuccess } from "../utils/api-response.js";
import { AppError } from "../utils/app-error.js";

export function createJobOpeningRouter(): Router {
  const router = Router();
  const base = "/admin/job-openings";
  const detail = `${base}/:id`;
  const repository = new JobOpeningRepository(prisma);
  const authenticate = createAuthenticateMiddleware(
    new SessionManagementService(new PrismaSessionManagementRepository()),
  );

  const limit: RequestHandler = async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");

    enforceLimit(
      res,
      await consumeJobOpeningManagementRequests(
        req.ip ?? req.socket.remoteAddress ?? "unknown",
        getAuthentication(res).user.id,
        req.method !== "GET" && req.method !== "HEAD",
      ),
    );

    next();
  };

  const read = [authenticate, requirePermissions("job-openings:read"), limit];
  const create = [
    authenticate,
    requirePermissions("job-openings:read", "job-openings:create"),
    limit,
  ];
  const update = [
    authenticate,
    requirePermissions("job-openings:read", "job-openings:update"),
    limit,
  ];
  const publish = [
    authenticate,
    requirePermissions("job-openings:read", "job-openings:publish"),
    limit,
  ];
  const remove = [
    authenticate,
    requirePermissions("job-openings:read", "job-openings:delete"),
    limit,
  ];
  const id = (value: unknown) => jobOpeningIdParamsSchema.parse(value).id;
  router.use(base, (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  router.get(base, ...read, async (req, res) => {
    sendPaginated(res, await repository.list(jobOpeningAdminListQuerySchema.parse(req.query)));
  });
  router.post(base, ...create, async (req, res) => {
    sendCreated(res, await repository.create(createJobOpeningSchema.parse(req.body)));
  });
  router.get(detail, ...read, async (req, res) => {
    sendSuccess(res, await repository.detail(id(req.params)));
  });
  router.put(detail, ...update, async (req, res) => {
    sendSuccess(
      res,
      await repository.replace(id(req.params), replaceJobOpeningSchema.parse(req.body)),
    );
  });
  router.put(`${detail}/translations/tr`, ...update, async (req, res) => {
    sendSuccess(
      res,
      await repository.translation(
        id(req.params),
        replaceJobOpeningTranslationSchema.parse(req.body),
      ),
    );
  });
  router.delete(`${detail}/translations/tr`, ...update, async (req, res) => {
    sendSuccess(
      res,
      await repository.removeTranslation(
        id(req.params),
        jobOpeningVersionSchema.parse(req.body).expectedVersion,
      ),
    );
  });
  router.patch(`${detail}/status`, ...publish, async (req, res) => {
    sendSuccess(
      res,
      await repository.status(id(req.params), jobOpeningStatusCommandSchema.parse(req.body)),
    );
  });
  router.delete(detail, ...remove, async (req, res) => {
    await repository.remove(
      id(req.params),
      jobOpeningVersionSchema.parse(req.body).expectedVersion,
    );
    sendNoContent(res);
  });
  const publicLimit: RequestHandler = async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    enforceLimit(
      res,
      await consumePublicJobOpeningRequests(req.ip ?? req.socket.remoteAddress ?? "unknown"),
    );
    next();
  };
  router.get("/public/job-openings", publicLimit, async (req, res) => {
    sendPaginated(
      res,
      await repository.publicList(publicJobOpeningListQuerySchema.parse(req.query)),
    );
  });
  router.get("/public/job-openings/:locale/:slug", publicLimit, async (req, res) => {
    const params = publicJobOpeningParamsSchema.safeParse(req.params);
    if (!params.success) throw new AppError("Job opening not found", 404, "JOB_NOT_FOUND");
    sendSuccess(res, await repository.publicDetail(params.data.locale, params.data.slug));
  });
  return router;
}
