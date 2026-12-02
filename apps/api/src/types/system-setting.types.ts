export const SETTING_GROUPS = ["GENERAL", "SEO", "CONTACT", "SYSTEM"] as const;

export type SettingGroupValue = (typeof SETTING_GROUPS)[number];

export type JsonObject = {
  [Key in string]?: JsonValue;
};

export type JsonArray = JsonValue[];

export type JsonValue = string | number | boolean | null | JsonObject | JsonArray;

export type SettingValue = Exclude<JsonValue, null>;

export interface SystemSettingEntity {
  id: string;
  key: string;
  value: JsonValue;
  group: SettingGroupValue;
  description: string | null;
  isPublic: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface SystemSettingDto {
  id: string;
  key: string;
  value: JsonValue;
  group: SettingGroupValue;
  description: string | null;
  isPublic: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSystemSettingInput {
  key: string;
  value: SettingValue;
  group?: SettingGroupValue;
  description?: string | null;
}

export interface UpdateSystemSettingInput {
  value?: SettingValue;
  group?: SettingGroupValue;
  description?: string | null;
}

export interface SystemSettingFilters {
  group?: SettingGroupValue;
  limit?: number;
}

export type SystemSettingSortField = "key" | "createdAt" | "updatedAt";

export interface SystemSettingPaginationInput {
  page: number;
  limit: number;
  group?: SettingGroupValue;
  sortBy: SystemSettingSortField;
  sortOrder: "asc" | "desc";
}

export interface SystemSettingPage {
  items: SystemSettingEntity[];
  total: number;
}
