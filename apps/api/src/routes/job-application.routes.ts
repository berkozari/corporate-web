import express, { Router, type RequestHandler } from "express";
import {
  publicJobApplicationSchema,
  jobApplicationIdSchema,
  jobApplicationListQuerySchema,
  jobApplicationStatusCommandSchema,
  jobApplicationNoteInputSchema,
  contactManagementPageQuerySchema,
} from "@corporate-web/contracts";
import { env } from "../config/env.js";
import { enforceLimit } from "../controllers/auth.controller.js";
import {
  consumeCareerUploadAttempts,
  consumeCareerEmailRequests,
  consumeJobApplicationManagementRequests,
} from "../lib/login-rate-limit.js";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../utils/app-error.js";
import { sendCreated, sendPaginated, sendSuccess } from "../utils/api-response.js";
import { decodeCareerCv } from "../modules/career/career-cv.js";
import {
  assertCareerNotice,
  submitJobApplication,
} from "../modules/career/job-application-submission.js";
import { JobApplicationManagementRepository } from "../modules/career/job-application-management.repository.js";
import {
  createAuthenticateMiddleware,
  getAuthentication,
} from "../middlewares/authenticate.middleware.js";
import { requirePermissions } from "../middlewares/authorize.middleware.js";
import { PrismaSessionManagementRepository } from "../repositories/session-management.repository.js";
import { SessionManagementService } from "../services/session-management.service.js";

export function createPublicJobApplicationRouter(): Router {
  const router = Router();
  const path = "/public/job-applications";
  const parse = express.json({ limit: "8mb", inflate: false, strict: true });
  let active = 0;
  router.use(path, (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  router.post(path, async (req, res, next) => {
    enforceLimit(
      res,
      await consumeCareerUploadAttempts(req.ip ?? req.socket.remoteAddress ?? "unknown"),
    );
    const origin = req.get("origin");
    if (origin && !env.CORS_ORIGINS.includes(origin))
      throw new AppError("Origin is not allowed", 403, "CAREER_ORIGIN_FORBIDDEN");
    if (Object.keys(req.query).length !== 0)
      throw new AppError("Query parameters are not allowed", 400, "VALIDATION_ERROR");
    if (!env.CAREER_PRIVACY_NOTICE_VERSION)
      throw new AppError("Applications temporarily unavailable", 503, "SERVICE_UNAVAILABLE");
    if (
      !/^application\/json(?:\s*;\s*charset\s*=\s*(?:"utf-8"|utf-8))?$/i.test(
        req.get("content-type") ?? "",
      ) ||
      (req.get("content-encoding") ?? "identity").toLowerCase() !== "identity"
    )
      throw new AppError("Expected uncompressed UTF-8 JSON", 415, "CAREER_UNSUPPORTED_MEDIA_TYPE");
    if (active >= 4) {
      res.set("Retry-After", "5");
      throw new AppError("Applications temporarily unavailable", 503, "SERVICE_UNAVAILABLE");
    }
    active++;
    // Hold the slot through parsing AND the async write even if the client disconnects.
    parse(req, res, (error?: unknown) => {
      if (error) {
        active--;
        next(error);
        return;
      }
      void (async () => {
        try {
          const {
            cvBase64,
            website: _website,
            ...input
          } = publicJobApplicationSchema.parse(req.body);
          assertCareerNotice(input.privacyNoticeVersion, env.CAREER_PRIVACY_NOTICE_VERSION);
          enforceLimit(res, await consumeCareerEmailRequests(input.email));
          const bytes = decodeCareerCv(cvBase64);
          sendCreated(res, await submitJobApplication(prisma, input, bytes));
        } catch (cause) {
          next(cause);
        } finally {
          active--;
        }
      })();
    });
  });
  return router;
}
export function createJobApplicationManagementRouter(): Router {
  const router = Router();
  const base = "/admin/job-applications";
  const detail = `${base}/:id`;
  const authenticate = createAuthenticateMiddleware(
    new SessionManagementService(new PrismaSessionManagementRepository()),
  );
  const repository = new JobApplicationManagementRepository(prisma);
  const limit: RequestHandler = async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    enforceLimit(
      res,
      await consumeJobApplicationManagementRequests(
        req.ip ?? req.socket.remoteAddress ?? "unknown",
        getAuthentication(res).user.id,
        req.method !== "GET" && req.method !== "HEAD",
        req.path.endsWith("/cv"),
      ),
    );
    next();
  };
  const read = [authenticate, requirePermissions("job-applications:read"), limit];
  const status = [
    authenticate,
    requirePermissions("job-applications:read", "job-applications:update-status"),
    limit,
  ];
  const note = [
    authenticate,
    requirePermissions("job-applications:read", "job-applications:add-note"),
    limit,
  ];
  const download = [
    authenticate,
    requirePermissions("job-applications:read", "job-applications:download-cv"),
    limit,
  ];
  const id = (value: unknown) => jobApplicationIdSchema.parse(value).id;
  router.use(base, (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  router.get(base, ...read, async (req, res) => {
    sendPaginated(res, await repository.list(jobApplicationListQuerySchema.parse(req.query)));
  });
  router.get(detail, ...read, async (req, res) => {
    sendSuccess(res, await repository.detail(id(req.params)));
  });
  router.patch(`${detail}/status`, ...status, async (req, res) => {
    sendSuccess(
      res,
      await repository.changeStatus(
        id(req.params),
        getAuthentication(res).user.id,
        jobApplicationStatusCommandSchema.parse(req.body),
      ),
    );
  });
  router.get(`${detail}/notes`, ...read, async (req, res) => {
    sendPaginated(
      res,
      await repository.notes(id(req.params), contactManagementPageQuerySchema.parse(req.query)),
    );
  });
  router.post(`${detail}/notes`, ...note, async (req, res) => {
    sendCreated(
      res,
      await repository.addNote(
        id(req.params),
        getAuthentication(res).user.id,
        jobApplicationNoteInputSchema.parse(req.body).body,
      ),
    );
  });
  router.get(`${detail}/events`, ...read, async (req, res) => {
    sendPaginated(
      res,
      await repository.events(id(req.params), contactManagementPageQuerySchema.parse(req.query)),
    );
  });
  router.get(`${detail}/cv`, ...download, async (req, res) => {
    const bytes = await repository.download(id(req.params));
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="cv.pdf"',
      "X-Content-Type-Options": "nosniff",
      "Content-Length": String(bytes.length),
      "Cache-Control": "private, no-store",
    });
    res.status(200).end(bytes);
  });
  return router;
}
