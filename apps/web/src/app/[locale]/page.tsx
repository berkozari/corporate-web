import { getLocale, getTranslations } from "next-intl/server";
import { getPublicSite } from "../../features/site-configuration/services/public-site.api";
export default async function Home() {
  const t = await getTranslations("HomePage");
  const site = await getPublicSite(await getLocale());
  return (
    <main className="mx-auto max-w-5xl space-y-6 bg-background px-6 py-16 text-foreground">
      <h1 className="text-4xl font-bold">{site?.settings?.siteName ?? t("title")}</h1>
      {site?.settings ? (
        site.settings.description && <p>{site.settings.description}</p>
      ) : (
        <p>{t("description")}</p>
      )}
    </main>
  );
}
