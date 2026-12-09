import { DEFAULT_SITE_LOCALE, SITE_LOCALES } from "@corporate-web/contracts";
import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: SITE_LOCALES,
  defaultLocale: DEFAULT_SITE_LOCALE,
  localePrefix: "always",
  localeDetection: false,
  localeCookie: false,
  alternateLinks: false,
});
