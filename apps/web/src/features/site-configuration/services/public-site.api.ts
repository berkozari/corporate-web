import { cache } from "react";
import { siteLocaleSchema, publicSiteConfigurationResponseSchema } from "@corporate-web/contracts";
export function siteApiOrigin() {
  const url = new URL(process.env.CMS_API_ORIGIN ?? "");
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error("Invalid CMS_API_ORIGIN");
  return url.origin;
}
export const getPublicSite = cache(async (locale: string) => {
  const lang = siteLocaleSchema.safeParse(locale);
  if (!lang.success) return null;
  try {
    const response = await fetch(
      new URL(`/api/v1/public/site-configuration/${lang.data}`, siteApiOrigin()),
      {
        cache: "no-store",
        redirect: "error",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!response.ok) {
      await response.body?.cancel();
      return null;
    }
    const parsed = publicSiteConfigurationResponseSchema.safeParse(await response.json());
    if (!parsed.success || parsed.data.data.locale !== lang.data) return null;
    return parsed.data.data;
  } catch {
    return null;
  }
});
