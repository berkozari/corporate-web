import { PageAnalytics } from "@/features/analytics/Analytics";
import { getLocale, getTranslations } from "next-intl/server";
import { getPublicSite } from "../../features/site-configuration/services/public-site.api";
import { homeMetadata, seoUrl } from "../../features/seo/seo";
import { JsonLd } from "../../features/seo/JsonLd";
export async function generateMetadata() {
  const locale = (await getLocale()) === "tr" ? "tr" : "en";
  const t = await getTranslations("HomePage");
  const site = await getPublicSite(locale);
  return homeMetadata(
    locale,
    site?.settings?.siteName ?? t("title"),
    site?.settings ? (site.settings.description ?? undefined) : t("description"),
  );
}
export default async function Home() {
  const t = await getTranslations("HomePage");
  const site = await getPublicSite(await getLocale());
  return (
    <main className="site-container site-home space-y-6">
      {site && <PageAnalytics locale={site.locale} category="HOME" />}
      <JsonLd
        value={{
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: site?.settings?.siteName ?? t("title"),
          url: seoUrl((await getLocale()) === "tr" ? "/tr" : "/en"),
          inLanguage: await getLocale(),
        }}
      />
      <h1 className="site-title">{site?.settings?.siteName ?? t("title")}</h1>
      {site?.settings ? (
        site.settings.description && <p className="site-lead">{site.settings.description}</p>
      ) : (
        <p className="site-lead">{t("description")}</p>
      )}
    </main>
  );
}
