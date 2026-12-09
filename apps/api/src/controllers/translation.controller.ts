import type { RequestHandler } from "express";
import {
  pageIdParamsSchema,
  pageTranslationParamsSchema,
  pageTranslationSchema,
  type PageTranslationData,
} from "@corporate-web/contracts";
import type { PageTranslation } from "../generated/prisma/client.js";
import { getAuthentication } from "../middlewares/authenticate.middleware.js";
import type { TranslationService } from "../modules/localization/translation.service.js";
import { sendCreated, sendSuccess } from "../utils/api-response.js";

function serializeTranslation(row: PageTranslation): PageTranslationData {
  return pageTranslationSchema.parse({
    ...row,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
}

export function createTranslationController(service: TranslationService) {
  const list: RequestHandler = async (req, res) => {
    const { id } = pageIdParamsSchema.parse(req.params);
    const rows = await service.list(id);
    sendSuccess(res, rows.map(serializeTranslation));
  };

  const detail: RequestHandler = async (req, res) => {
    const { id, locale } = pageTranslationParamsSchema.parse(req.params);

    sendSuccess(res, serializeTranslation(await service.get(id, locale)));
  };

  const create: RequestHandler = async (req, res) => {
    const { id, locale } = pageTranslationParamsSchema.parse(req.params);

    const row = await service.create(id, locale, req.body, getAuthentication(res).user.id);

    sendCreated(res, serializeTranslation(row));
  };

  const replace: RequestHandler = async (req, res) => {
    const { id, locale } = pageTranslationParamsSchema.parse(req.params);

    const row = await service.replace(id, locale, req.body, getAuthentication(res).user.id);

    sendSuccess(res, serializeTranslation(row));
  };

  const remove: RequestHandler = async (req, res) => {
    const { id, locale } = pageTranslationParamsSchema.parse(req.params);

    await service.remove(id, locale, getAuthentication(res).user.id);

    res.status(204).end();
  };

  return { list, detail, create, replace, remove };
}
