import type { SiteLocale } from "@corporate-web/contracts";
import en from "../../messages/en.json";
import tr from "../../messages/tr.json";

const messages = {
  en,
  tr,
} satisfies Record<SiteLocale, typeof en>;

export function getSiteMessages(locale: SiteLocale) {
  return messages[locale];
}
