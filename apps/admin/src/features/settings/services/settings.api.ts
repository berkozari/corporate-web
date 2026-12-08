import { z } from "zod";
import { authenticatedRequest } from "@/services/api/authenticated-api";
import {
  createSettingSchema,
  settingFieldsSchema,
  settingKeySchema,
  settingResponseSchema,
  settingsResponseSchema,
  type CreateSetting,
  type SettingFields,
  type SettingGroup,
} from "../schemas/settings.schema";
const endpoint = "/admin/settings";
export function listSettings(page: number, group: SettingGroup | "", signal: AbortSignal) {
  return authenticatedRequest(endpoint, settingsResponseSchema, {
    params: { page, limit: 10, ...(group ? { group } : {}) },
    signal,
  });
}
export function createSetting(input: CreateSetting) {
  return authenticatedRequest(endpoint, settingResponseSchema, {
    method: "POST",
    data: createSettingSchema.parse(input),
  });
}
export function updateSetting(key: string, input: SettingFields) {
  return authenticatedRequest(endpoint + "/" + settingKeySchema.parse(key), settingResponseSchema, {
    method: "PATCH",
    data: settingFieldsSchema.parse(input),
  });
}
export function deleteSetting(key: string) {
  return authenticatedRequest(endpoint + "/" + settingKeySchema.parse(key), z.undefined(), {
    method: "DELETE",
  });
}
