import { z } from "zod";
import { paginatedResponseSchema } from "@corporate-web/contracts";

export const settingGroupSchema = z.enum(["GENERAL", "SEO", "CONTACT", "SYSTEM"]);
export type SettingGroup = z.infer<typeof settingGroupSchema>;
export const settingKeySchema = z
  .string()
  .trim()
  .min(3)
  .max(150)
  .regex(/^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)+$/);
const valueSchema = z.json().refine((value) => value !== null);
export const settingFieldsSchema = z.strictObject({
  value: valueSchema,
  group: settingGroupSchema,
  description: z.string().trim().min(1).max(500).nullable(),
});
export const createSettingSchema = settingFieldsSchema.extend({ key: settingKeySchema });
export const settingSchema = z.strictObject({
  id: z.uuid(),
  key: settingKeySchema,
  value: z.json(),
  group: settingGroupSchema,
  description: z.string().nullable(),
  isPublic: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const settingsResponseSchema = paginatedResponseSchema(settingSchema);
export const settingResponseSchema = z.strictObject({
  success: z.literal(true),
  data: settingSchema,
});
export type Setting = z.infer<typeof settingSchema>;
export type SettingFields = z.infer<typeof settingFieldsSchema>;
export type CreateSetting = z.infer<typeof createSettingSchema>;
export function parseSettingForm(input: {
  key: string;
  value: string;
  group: string;
  description: string;
}): CreateSetting {
  let value: unknown;
  try {
    value = JSON.parse(input.value);
  } catch {
    throw new Error("Enter valid JSON (strings require double quotes).");
  }
  const parsed = createSettingSchema.safeParse({
    key: input.key,
    value,
    group: input.group,
    description: input.description.trim() || null,
  });
  if (!parsed.success)
    throw new Error("Check the setting key, group, description and non-null JSON value.");
  return parsed.data;
}
