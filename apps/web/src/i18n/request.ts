import { isSiteLocale } from "@corporate-web/contracts";
import { notFound } from "next/navigation";
import * as rootParams from "next/root-params";
import { getRequestConfig } from "next-intl/server";
import { getSiteMessages } from "./messages";

export default getRequestConfig(async ({ locale }) => {
  const candidate = locale ?? (await rootParams.locale());

  if (!isSiteLocale(candidate)) {
    notFound();
  }

  return {
    locale: candidate,
    messages: getSiteMessages(candidate),
    timeZone: "UTC",
  };
});
