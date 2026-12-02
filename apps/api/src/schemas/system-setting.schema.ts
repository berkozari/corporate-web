import { z } from "zod";

import { SETTING_GROUPS } from "../types/system-setting.types.js";

import { paginationQueryShape, sortOrderSchema } from "./pagination.schema.js";

export const settingKeySchema = z
  .string()
  .trim()
  .min(3)
  .max(150)
  .regex(/^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)+$/, "Invalid setting key");

export const settingGroupSchema = z.enum(SETTING_GROUPS);

export const settingValueSchema = z.json().refine((value) => value !== null, {
  message: "Setting value cannot be null",
});

export const createSystemSettingSchema = z.strictObject({
  key: settingKeySchema,
  value: settingValueSchema,
  group: settingGroupSchema.default("GENERAL"),
  description: z.string().trim().min(1).max(500).nullable().optional(),
});

export const updateSystemSettingSchema = z
  .strictObject({
    value: settingValueSchema.optional(),
    group: settingGroupSchema.optional(),
    description: z.string().trim().min(1).max(500).nullable().optional(),
  })
  .refine(
    (input) =>
      input.value !== undefined || input.group !== undefined || input.description !== undefined,
    {
      message: "At least one field must be provided",
    },
  );

export const systemSettingFiltersSchema = z.strictObject({
  group: settingGroupSchema.optional(),
  limit: z.number().int().min(1).max(100).default(50),
});

export const systemSettingPaginationSchema = z.strictObject({
  ...paginationQueryShape,

  group: settingGroupSchema.optional(),

  sortBy: z.enum(["key", "createdAt", "updatedAt"]).default("key"),

  sortOrder: sortOrderSchema.default("asc"),
});
