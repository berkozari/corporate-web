import type { RequestHandler } from "express";
import { pageIdParamsSchema } from "@corporate-web/contracts";
import { getAuthentication } from "../middlewares/authenticate.middleware.js";
import type { PageMediaService } from "../modules/pages/page-media.service.js";
import { sendSuccess } from "../utils/api-response.js";
export function createPageMediaController(service: PageMediaService) {
  const get: RequestHandler = async (req, res) => {
    sendSuccess(res, await service.get(pageIdParamsSchema.parse(req.params).id));
  };
  const update: RequestHandler = async (req, res) => {
    sendSuccess(
      res,
      await service.update(
        pageIdParamsSchema.parse(req.params).id,
        req.body,
        getAuthentication(res).user.id,
      ),
    );
  };
  return { get, update };
}
