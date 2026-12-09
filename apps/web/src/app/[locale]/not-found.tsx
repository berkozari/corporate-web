import { getTranslations } from "next-intl/server";
import { Link } from "../../i18n/navigation";

export default async function NotFoundPage() {
  const t = await getTranslations("NotFound");

  return (
    <main className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-6 text-center">
      <span className="text-6xl font-bold">404</span>

      <h1 className="text-2xl font-semibold">{t("title")}</h1>

      <p className="text-muted-foreground">{t("description")}</p>

      <Link href="/" className="rounded-md bg-primary px-4 py-2 text-primary-foreground">
        {t("backHome")}
      </Link>
    </main>
  );
}
