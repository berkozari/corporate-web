import { corporateEditorialBatchSchema } from "@corporate-web/contracts";
import { applyEditorialBatch } from "../modules/corporate-content/editorial-batch.repository.js";
import { Router, type RequestHandler } from "express";
import {
  createTeamMemberSchema,
  teamMemberIdParamsSchema,
  teamMemberListQuerySchema,
  teamMemberMediaSchema,
  teamMemberTranslationInputSchema,
  teamMemberTranslationParamsSchema,
  updateTeamMemberSchema,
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
import { consumeTeamMemberRequests } from "../lib/login-rate-limit.js";
import { prisma } from "../lib/prisma.js";
import { TeamMemberRepository } from "../modules/corporate-content/team-member.repository.js";
import { TeamMemberManagementService } from "../modules/corporate-content/team-member.service.js";
import { sendCreated, sendNoContent, sendPaginated, sendSuccess } from "../utils/api-response.js";

export function createTeamMemberRouter(): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(
    new SessionManagementService(new PrismaSessionManagementRepository()),
  );
  const teamMember = new TeamMemberManagementService(new TeamMemberRepository(prisma));
  const limit: RequestHandler = async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    enforceLimit(
      res,
      await consumeTeamMemberRequests(
        req.ip ?? req.socket.remoteAddress ?? "unknown",
        getAuthentication(res).user.id,
        req.method !== "GET" && req.method !== "HEAD",
      ),
    );
    next();
  };
  const read = [authenticate, requirePermissions("team-members:read"), limit];
  const create = [authenticate, requirePermissions("team-members:create"), limit];
  const update = [authenticate, requirePermissions("team-members:update"), limit];
  const remove = [authenticate, requirePermissions("team-members:delete"), limit];
  const base = "/admin/team-members";
  const detail = `${base}/:id`;
  const translations = `${detail}/translations`;
  const translation = `${translations}/:locale`;
  const media = `${detail}/media`;
  const params = { params: teamMemberIdParamsSchema };
  const localized = { params: teamMemberTranslationParamsSchema };
  router.patch(
    `${base}/editorial-batch`,
    ...update,
    validateRequest({ body: corporateEditorialBatchSchema }),
    async (req, res) => {
      sendSuccess(res, await applyEditorialBatch(prisma, "team-members", req.body));
    },
  );
  router.get(
    base,
    ...read,
    validateRequest({ query: teamMemberListQuerySchema }),
    async (req, res) => {
      sendPaginated(res, await teamMember.list(req.query));
    },
  );
  router.post(
    base,
    ...create,
    validateRequest({ body: createTeamMemberSchema }),
    async (req, res) => {
      sendCreated(res, await teamMember.create(req.body));
    },
  );
  router.get(detail, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await teamMember.detail(teamMemberIdParamsSchema.parse(req.params).id));
  });
  router.patch(
    detail,
    ...update,
    validateRequest({ ...params, body: updateTeamMemberSchema }),
    async (req, res) => {
      sendSuccess(
        res,
        await teamMember.update(teamMemberIdParamsSchema.parse(req.params).id, req.body),
      );
    },
  );
  router.delete(detail, ...remove, validateRequest(params), async (req, res) => {
    await teamMember.remove(teamMemberIdParamsSchema.parse(req.params).id);
    sendNoContent(res);
  });
  router.get(translations, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await teamMember.translations(teamMemberIdParamsSchema.parse(req.params).id));
  });
  router.get(translation, ...read, validateRequest(localized), async (req, res) => {
    sendSuccess(
      res,
      await teamMember.translation(teamMemberTranslationParamsSchema.parse(req.params).id),
    );
  });
  router.put(
    translation,
    ...update,
    validateRequest({ ...localized, body: teamMemberTranslationInputSchema }),
    async (req, res) => {
      sendSuccess(
        res,
        await teamMember.putTranslation(
          teamMemberTranslationParamsSchema.parse(req.params).id,
          req.body,
        ),
      );
    },
  );
  router.delete(translation, ...update, validateRequest(localized), async (req, res) => {
    await teamMember.removeTranslation(teamMemberTranslationParamsSchema.parse(req.params).id);
    sendNoContent(res);
  });
  router.get(media, ...read, validateRequest(params), async (req, res) => {
    sendSuccess(res, await teamMember.media(teamMemberIdParamsSchema.parse(req.params).id));
  });
  router.patch(
    media,
    ...update,
    validateRequest({ ...params, body: teamMemberMediaSchema }),
    async (req, res) => {
      sendSuccess(
        res,
        await teamMember.setMedia(teamMemberIdParamsSchema.parse(req.params).id, req.body),
      );
    },
  );
  return router;
}
