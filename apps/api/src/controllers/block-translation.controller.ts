import type { RequestHandler } from "express";
import {
  blockPageParamsSchema,
  blockTranslationParamsSchema,
  blockTranslationInputSchema,
} from "@corporate-web/contracts";
import type { BlockTranslationRepository } from "../modules/localization/block-translation.repository.js";
import { getAuthentication } from "../middlewares/authenticate.middleware.js";
import { sendSuccess, sendCreated } from "../utils/api-response.js";

export function createBlockTranslationController(repository: BlockTranslationRepository) {
  const list: RequestHandler = async (req, res) => {
    const { pageId } = blockPageParamsSchema.parse(req.params);

    sendSuccess(res, await repository.list(pageId));
  };

  const detail: RequestHandler = async (req, res) => {
    const { pageId, blockId } = blockTranslationParamsSchema.parse(req.params);

    sendSuccess(res, await repository.detail(pageId, blockId));
  };

  const create: RequestHandler = async (req, res) => {
    const { pageId, blockId } = blockTranslationParamsSchema.parse(req.params);

    const content = blockTranslationInputSchema.parse(req.body);

    sendCreated(
      res,
      await repository.save(pageId, blockId, content, getAuthentication(res).user.id, "create"),
    );
  };

  const replace: RequestHandler = async (req, res) => {
    const { pageId, blockId } = blockTranslationParamsSchema.parse(req.params);

    const content = blockTranslationInputSchema.parse(req.body);

    sendSuccess(
      res,
      await repository.save(pageId, blockId, content, getAuthentication(res).user.id, "replace"),
    );
  };

  const remove: RequestHandler = async (req, res) => {
    const { pageId, blockId } = blockTranslationParamsSchema.parse(req.params);

    await repository.remove(pageId, blockId, getAuthentication(res).user.id);

    res.status(204).end();
  };

  return { list, detail, create, replace, remove };
}
