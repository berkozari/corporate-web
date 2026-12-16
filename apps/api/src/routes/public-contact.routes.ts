import express, { Router } from "express";
import { env } from "../config/env.js";
import { enforceLimit } from "../controllers/auth.controller.js";
import { consumePublicContactRequests } from "../lib/login-rate-limit.js";
import { prisma } from "../lib/prisma.js";
import { createContactAbuseGuard } from "../modules/contact/contact-abuse.js";
import { ContactSubmissionRepository } from "../modules/contact/contact-submission.repository.js";
import { ContactSubmissionService } from "../modules/contact/contact-submission.service.js";
import { sendCreated } from "../utils/api-response.js";
import { AppError } from "../utils/app-error.js";

export function createPublicContactRouter(): Router {
  const router = Router();
  const service = new ContactSubmissionService(
    new ContactSubmissionRepository(prisma),
    env.CONTACT_PRIVACY_NOTICE_VERSION,
  );

  const guard = createContactAbuseGuard(env.REDIS_URL, env.AUTH_CSRF_SECRET);

  router.use("/public/contact", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  router.post(
    "/public/contact",
    async (req, res, next) => {
      enforceLimit(
        res,
        await consumePublicContactRequests(req.ip ?? req.socket.remoteAddress ?? "unknown"),
      );
      const origin = req.get("origin");
      if (origin && !env.CORS_ORIGINS.includes(origin)) {
        throw new AppError("Origin is not allowed", 403, "CONTACT_ORIGIN_FORBIDDEN");
      }
      if (Object.keys(req.query).length !== 0) {
        throw new AppError("Query parameters are not allowed", 400, "VALIDATION_ERROR");
      }
      const type = req.get("content-type") ?? "";
      const encoding = req.get("content-encoding") ?? "identity";
      if (
        !/^application\/json(?:\s*;\s*charset\s*=\s*(?:"utf-8"|utf-8))?$/i.test(type) ||
        encoding.toLowerCase() !== "identity"
      ) {
        throw new AppError(
          "Expected an uncompressed UTF-8 JSON request",
          415,
          "CONTACT_UNSUPPORTED_MEDIA_TYPE",
        );
      }
      next();
    },
    express.json({ limit: "64kb", inflate: false, strict: true }),
    async (req, res) => {
      sendCreated(
        res,
        await service.submit(req.body, async (input) => {
          const decision = await guard(input);
          if (decision.kind === "duplicate") {
            res.set("Retry-After", String(decision.retryAfter));
            throw new AppError(
              "Repeated submission; wait before retrying",
              409,
              "CONTACT_DUPLICATE_SUBMISSION",
            );
          }
          if (decision.kind === "limited") enforceLimit(res, decision.retryAfter);
        }),
      );
    },
  );
  return router;
}
