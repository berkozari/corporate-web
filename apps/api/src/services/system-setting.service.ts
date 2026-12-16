import { SITE_CONFIGURATION_KEY, SITE_LEGAL_CONSENT_KEY } from "@corporate-web/contracts";
import { AppError } from "../utils/app-error.js";
import { SystemSettingNotFoundError } from "../errors/system-setting.errors.js";

import { toSystemSettingDto } from "../mappers/system-setting.mapper.js";

import type { SystemSettingRepository } from "../repositories/interfaces/system-setting.repository.interface.js";

import {
  createSystemSettingSchema,
  settingKeySchema,
  systemSettingFiltersSchema,
  updateSystemSettingSchema,
  systemSettingPaginationSchema,
} from "../schemas/system-setting.schema.js";

import type {
  CreateSystemSettingInput,
  SettingValue,
  SystemSettingDto,
  UpdateSystemSettingInput,
} from "../types/system-setting.types.js";

import type { PaginatedResult } from "@corporate-web/contracts";

import { createPaginationMeta } from "../utils/pagination.js";

function assertWritableKey(key: string) {
  if (key === SITE_CONFIGURATION_KEY || key === SITE_LEGAL_CONSENT_KEY)
    throw new AppError(
      "Use Site Configuration to manage this key",
      409,
      "SITE_CONFIGURATION_MANAGED_KEY",
    );
}

export class SystemSettingService {
  constructor(private readonly repository: SystemSettingRepository) {}

  async getByKey(key: string): Promise<SystemSettingDto> {
    const validKey = settingKeySchema.parse(key);

    const setting = await this.repository.findByKey(validKey);

    if (!setting) {
      throw new SystemSettingNotFoundError();
    }

    return toSystemSettingDto(setting);
  }

  async list(input: unknown = {}): Promise<SystemSettingDto[]> {
    const filters = systemSettingFiltersSchema.parse(input);

    const settings = await this.repository.findMany({
      limit: filters.limit,
      ...(filters.group !== undefined ? { group: filters.group } : {}),
    });

    return settings.map(toSystemSettingDto);
  }

  async listPage(input: unknown = {}): Promise<PaginatedResult<SystemSettingDto>> {
    const query = systemSettingPaginationSchema.parse(input);

    const result = await this.repository.findPage({
      page: query.page,
      limit: query.limit,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
      ...(query.group !== undefined ? { group: query.group } : {}),
    });

    return {
      items: result.items.map(toSystemSettingDto),

      pagination: createPaginationMeta(query, result.total),
    };
  }

  async create(input: unknown): Promise<SystemSettingDto> {
    const validated = createSystemSettingSchema.parse(input);
    assertWritableKey(validated.key);

    const data: CreateSystemSettingInput = {
      key: validated.key,
      value: validated.value as SettingValue,
      group: validated.group,
      ...(validated.description !== undefined ? { description: validated.description } : {}),
    };

    const setting = await this.repository.create(data);

    return toSystemSettingDto(setting);
  }

  async update(key: string, input: unknown): Promise<SystemSettingDto> {
    const validKey = settingKeySchema.parse(key);

    assertWritableKey(validKey);
    const validated = updateSystemSettingSchema.parse(input);

    const data: UpdateSystemSettingInput = {
      ...(validated.value !== undefined ? { value: validated.value as SettingValue } : {}),
      ...(validated.group !== undefined ? { group: validated.group } : {}),
      ...(validated.description !== undefined ? { description: validated.description } : {}),
    };

    const setting = await this.repository.updateByKey(validKey, data);

    return toSystemSettingDto(setting);
  }

  async delete(key: string): Promise<void> {
    const validKey = settingKeySchema.parse(key);

    assertWritableKey(validKey);
    await this.repository.deleteByKey(validKey);
  }
}
