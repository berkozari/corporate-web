import { z } from "zod";

export const SITE_LOCALES = ["en", "tr"] as const;

export const siteLocaleSchema = z.enum(SITE_LOCALES);

export type SiteLocale = z.infer<typeof siteLocaleSchema>;

export const DEFAULT_SITE_LOCALE: SiteLocale = "en";

export const SITE_LOCALE_LABELS = {
  en: "English",
  tr: "Türkçe",
} as const satisfies Record<SiteLocale, string>;

export function isSiteLocale(value: unknown): value is SiteLocale {
  return siteLocaleSchema.safeParse(value).success;
}
