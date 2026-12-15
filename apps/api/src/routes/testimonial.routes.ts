import { corporateEditorialBatchSchema } from "@corporate-web/contracts";
import { applyEditorialBatch } from "../modules/corporate-content/editorial-batch.repository.js";
import { Router, type RequestHandler } from "express";
import {
  createTestimonialSchema,
  testimonialIdParamsSchema,
  testimonialListQuerySchema,
  testimonialTranslationInputSchema,
  testimonialTranslationParamsSchema,
  updateTestimonialSchema,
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
import { consumeTestimonialRequests } from "../lib/login-rate-limit.js";
import { prisma } from "../lib/prisma.js";
import { TestimonialRepository } from "../modules/corporate-content/testimonial.repository.js";
import { TestimonialManagementService } from "../modules/corporate-content/testimonial.service.js";
import { sendCreated, sendNoContent, sendPaginated, sendSuccess } from "../utils/api-response.js";

export function createTestimonialRouter(): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(
    new SessionManagementService(new PrismaSessionManagementRepository()),
  );
  const testimonial = new TestimonialManagementService(new TestimonialRepository(prisma));
  const limit: RequestHandler = async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    enforceLimit(
      res,
      await consumeTestimonialRequests(
        req.ip ?? req.socket.remoteAddress ?? "unknown",
        getAuthentication(res).user.id,
        req.method !== "GET" && req.method !== "HEAD",
      ),
    );
    next();
  };
  const read = [authenticate, requirePermissions("testimonials:read"), limit];
  const create = [authenticate, requirePermissions("testimonials:create"), limit];
  const update = [authenticate, requirePermissions("testimonials:update"), limit];
  const remove = [authenticate, requirePermissions("testimonials:delete"), limit];
  const base = "/admin/testimonials";
  const detail = `${base}/:id`;
  const translations = `${detail}/translations`;
  const translation = `${translations}/:locale`;
  const params = { params: testimonialIdParamsSchema };
  const localized = { params: testimonialTranslationParamsSchema };
  router.patch(
    `${base}/editorial-batch`,
    ...update,
    validateRequest({ body: corporateEditorialBatchSchema }),
    async (req, res) => {
      sendSuccess(res, await applyEditorialBatch(prisma, "testimonials", req.body));
    },
  );
  router.get(
    base,
    ...read,
    validateRequest({ query: testimonialListQuerySchema }),
    async (req, res) => {
      sendPaginated(res, await testimonial.list(req.query));
    },
  );
  router.post(
    base,
    ...create,
    validateRequest({ body: createTestimonialSchema }),
    async (req, res) => {
      sendCreated(res, await testimonial.create(req.body));
    },
  );
  router.get(detail, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await testimonial.detail(testimonialIdParamsSchema.parse(req.params).id));
  });
  router.patch(
    detail,
    ...update,
    validateRequest({ ...params, body: updateTestimonialSchema }),
    async (req, res) => {
      sendSuccess(
        res,
        await testimonial.update(testimonialIdParamsSchema.parse(req.params).id, req.body),
      );
    },
  );
  router.delete(detail, ...remove, validateRequest(params), async (req, res) => {
    await testimonial.remove(testimonialIdParamsSchema.parse(req.params).id);
    sendNoContent(res);
  });
  router.get(translations, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(
      res,
      await testimonial.translations(testimonialIdParamsSchema.parse(req.params).id),
    );
  });
  router.get(translation, ...read, validateRequest(localized), async (req, res) => {
    sendSuccess(
      res,
      await testimonial.translation(testimonialTranslationParamsSchema.parse(req.params).id),
    );
  });
  router.put(
    translation,
    ...update,
    validateRequest({ ...localized, body: testimonialTranslationInputSchema }),
    async (req, res) => {
      sendSuccess(
        res,
        await testimonial.putTranslation(
          testimonialTranslationParamsSchema.parse(req.params).id,
          req.body,
        ),
      );
    },
  );
  router.delete(translation, ...update, validateRequest(localized), async (req, res) => {
    await testimonial.removeTranslation(testimonialTranslationParamsSchema.parse(req.params).id);
    sendNoContent(res);
  });
  return router;
}
