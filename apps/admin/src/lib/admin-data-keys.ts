import { queryKeys } from "./query-keys";
import type { SettingGroup } from "@/features/settings/schemas/settings.schema";
export const adminDataKeys = {
  readiness: ["public", "readiness"] as const,
  user: (scope: string) => [...queryKeys.session.scope(scope), "user"] as const,
  sessions: (scope: string) => [...queryKeys.session.scope(scope), "sessions"] as const,
  sessionPage: (scope: string, page: number) =>
    [...queryKeys.session.scope(scope), "sessions", page] as const,
  settings: (scope: string) => [...queryKeys.session.scope(scope), "settings"] as const,
  settingsPage: (scope: string, page: number, group: SettingGroup | "") =>
    [...queryKeys.session.scope(scope), "settings", page, group] as const,
};
