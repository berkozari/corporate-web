import { Prisma } from "../generated/prisma/client.js";

import type { PrismaClient } from "../generated/prisma/client.js";

import {
  SystemSettingConflictError,
  SystemSettingNotFoundError,
} from "../errors/system-setting.errors.js";

import type {
  CreateSystemSettingInput,
  SystemSettingEntity,
  SystemSettingFilters,
  UpdateSystemSettingInput,
  SystemSettingPaginationInput,
  SystemSettingPage,
} from "../types/system-setting.types.js";

import type { SystemSettingRepository } from "./interfaces/system-setting.repository.interface.js";

import { getPaginationOffset } from "../utils/pagination.js";

type DatabaseClient = Pick<PrismaClient, "systemSetting">;

export class PrismaSystemSettingRepository implements SystemSettingRepository {
  constructor(private readonly client: DatabaseClient) {}

  async findByKey(key: string): Promise<SystemSettingEntity | null> {
    return this.client.systemSetting.findUnique({
      where: { key },
    });
  }

  async findMany(filters: SystemSettingFilters): Promise<SystemSettingEntity[]> {
    return this.client.systemSetting.findMany({
      where: {
        ...(filters.group !== undefined ? { group: filters.group } : {}),
      },
      take: filters.limit ?? 50,
      orderBy: {
        key: "asc",
      },
    });
  }

  async findPage(input: SystemSettingPaginationInput): Promise<SystemSettingPage> {
    const where: Prisma.SystemSettingWhereInput = {
      ...(input.group !== undefined ? { group: input.group } : {}),
    };

    const orderBy: Prisma.SystemSettingOrderByWithRelationInput[] = [
      {
        [input.sortBy]: input.sortOrder,
      },
      {
        id: "asc",
      },
    ];

    const [items, total] = await Promise.all([
      this.client.systemSetting.findMany({
        where,
        orderBy,
        skip: getPaginationOffset(input),
        take: input.limit,
      }),

      this.client.systemSetting.count({
        where,
      }),
    ]);

    return {
      items,
      total,
    };
  }

  async create(input: CreateSystemSettingInput): Promise<SystemSettingEntity> {
    try {
      return await this.client.systemSetting.create({
        data: {
          key: input.key,
          value: input.value,
          group: input.group ?? "GENERAL",
          description: input.description ?? null,
          isPublic: false,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new SystemSettingConflictError();
      }

      throw error;
    }
  }

  async updateByKey(key: string, input: UpdateSystemSettingInput): Promise<SystemSettingEntity> {
    try {
      return await this.client.systemSetting.update({
        where: { key },
        data: {
          ...(input.value !== undefined ? { value: input.value } : {}),
          ...(input.group !== undefined ? { group: input.group } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
        throw new SystemSettingNotFoundError();
      }

      throw error;
    }
  }

  async deleteByKey(key: string): Promise<void> {
    try {
      await this.client.systemSetting.delete({
        where: { key },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
        throw new SystemSettingNotFoundError();
      }

      throw error;
    }
  }
}
