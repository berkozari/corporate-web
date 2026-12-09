import type { RequestHandler } from "express";
import {
  blockPageParamsSchema,
  blockIdParamsSchema,
  createPageBlockSchema,
  updatePageBlockSchema,
  type PageBlockDataResponse,
} from "@corporate-web/contracts";
import { getAuthentication } from "../middlewares/authenticate.middleware.js";
import type { BlockService, ValidatedBlock } from "../modules/page-builder/block.service.js";

import { sendCreated, sendSuccess } from "../utils/api-response.js";

export function serializeBlock(row: ValidatedBlock): PageBlockDataResponse {
  const { id, pageId, position, isEnabled, createdAt, updatedAt, type, schemaVersion, data } = row;
  return {
    id,
    pageId,
    position,
    isEnabled,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
    content: createPageBlockSchema.parse({ type, schemaVersion, data }),
  };
}

export function createBlockController(service: BlockService) {
  const list: RequestHandler = async (req, res) => {
    sendSuccess(
      res,
      (await service.list(blockPageParamsSchema.parse(req.params).pageId)).map(serializeBlock),
    );
  };
  const detail: RequestHandler = async (req, res) => {
    const { pageId, blockId } = blockIdParamsSchema.parse(req.params);
    sendSuccess(res, serializeBlock(await service.getById(pageId, blockId)));
  };
  const create: RequestHandler = async (req, res) => {
    const content = createPageBlockSchema.parse(req.body);

    sendCreated(
      res,
      serializeBlock(
        await service.create(
          blockPageParamsSchema.parse(req.params).pageId,
          content,
          getAuthentication(res).user.id,
        ),
      ),
    );
  };
  const update: RequestHandler = async (req, res) => {
    const { pageId, blockId } = blockIdParamsSchema.parse(req.params);
    const patch = updatePageBlockSchema.parse(req.body);

    sendSuccess(
      res,
      serializeBlock(await service.update(pageId, blockId, patch, getAuthentication(res).user.id)),
    );
  };
  const remove: RequestHandler = async (req, res) => {
    const { pageId, blockId } = blockIdParamsSchema.parse(req.params);
    await service.delete(pageId, blockId, getAuthentication(res).user.id);
    res.status(204).end();
  };
  const reorder: RequestHandler = async (req, res) => {
    sendSuccess(
      res,
      (
        await service.reorder(
          blockPageParamsSchema.parse(req.params).pageId,
          req.body,
          getAuthentication(res).user.id,
        )
      ).map(serializeBlock),
    );
  };
  return { list, detail, create, update, remove, reorder };
}
