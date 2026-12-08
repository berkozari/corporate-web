import type { RequestHandler } from "express";
import type { SystemSettingService } from "../services/system-setting.service.js";
import { z } from "zod";
import { settingKeySchema } from "../schemas/system-setting.schema.js";
import { sendSuccess, sendCreated, sendNoContent, sendPaginated } from "../utils/api-response.js";

export const settingParamsSchema = z.strictObject({ key: settingKeySchema });
export type SettingsOperations = Pick<
  SystemSettingService,
  "listPage" | "getByKey" | "create" | "update" | "delete"
>;

export function createSystemSettingController(service: SettingsOperations) {
  const list: RequestHandler = async (req, res) => {
    sendPaginated(res, await service.listPage(req.query));
  };
  const get: RequestHandler = async (req, res) => {
    sendSuccess(res, await service.getByKey(settingParamsSchema.parse(req.params).key));
  };
  const create: RequestHandler = async (req, res) => {
    sendCreated(res, await service.create(req.body));
  };
  const update: RequestHandler = async (req, res) => {
    sendSuccess(res, await service.update(settingParamsSchema.parse(req.params).key, req.body));
  };
  const remove: RequestHandler = async (req, res) => {
    await service.delete(settingParamsSchema.parse(req.params).key);
    sendNoContent(res);
  };
  return { list, get, create, update, remove };
}
