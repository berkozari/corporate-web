import type { SystemSettingDto, SystemSettingEntity } from "../types/system-setting.types.js";

export function toSystemSettingDto(entity: SystemSettingEntity): SystemSettingDto {
  return {
    id: entity.id,
    key: entity.key,
    value: entity.value,
    group: entity.group,
    description: entity.description,
    isPublic: entity.isPublic,
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  };
}
