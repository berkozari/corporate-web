import type { Router, RequestHandler } from "express";
import {
  pageIdParamsSchema,
  previewIssueSchema,
  previewRevokeParamsSchema,
  previewResolveSchema,
} from "@corporate-web/contracts";
import { requirePermissions } from "../middlewares/authorize.middleware.js";
import { validateRequest } from "../middlewares/validate-request.middleware.js";
import { enforceLimit } from "../controllers/auth.controller.js";
import { consumePageRequests } from "../lib/login-rate-limit.js";
import { prisma } from "../lib/prisma.js";
import { sendCreated, sendSuccess } from "../utils/api-response.js";
import {
  digestPreviewToken,
  RevisionPreviewService,
} from "../modules/publishing/revision-preview.service.js";
export function registerRevisionPreviewRoutes(
  router: Router,
  authenticate: RequestHandler,
  limit: RequestHandler,
) {
  const service = new RevisionPreviewService(prisma);
  const headers: RequestHandler = (_req, res, next) => {
    res.set({
      "Cache-Control": "private, no-store, max-age=0",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
      "Referrer-Policy": "no-referrer",
    });
    next();
  };
  const path = "/admin/pages/:id/revisions/working/preview-tokens";
  router.post(
    path,
    headers,
    authenticate,
    requirePermissions("pages:update"),
    limit,
    validateRequest({ params: pageIdParamsSchema, body: previewIssueSchema }),
    async (req, res) => {
      const { id } = pageIdParamsSchema.parse(req.params);
      sendCreated(res, await service.issue(id.toLowerCase(), req.body));
    },
  );
  router.delete(
    `${path}/:tokenId`,
    headers,
    authenticate,
    requirePermissions("pages:update"),
    limit,
    validateRequest({ params: previewRevokeParamsSchema }),
    async (req, res) => {
      const { id, tokenId } = previewRevokeParamsSchema.parse(req.params);
      await service.revoke(id.toLowerCase(), tokenId.toLowerCase());
      res.status(204).end();
    },
  );
  router.post(
    "/preview/resolve",
    headers,
    validateRequest({ body: previewResolveSchema }),
    async (req, res) => {
      const input = previewResolveSchema.parse(req.body);
      enforceLimit(
        res,
        await consumePageRequests(
          req.ip ?? req.socket.remoteAddress ?? "unknown",
          `preview:${digestPreviewToken(input.token)}`,
          false,
        ),
      );
      sendSuccess(res, await service.resolve(input));
    },
  );
}
