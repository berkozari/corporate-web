"use client";

import { SITE_LOCALES, SITE_LOCALE_LABELS } from "@corporate-web/contracts";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Link, usePathname } from "../../i18n/navigation";

export function LanguageSwitcher() {
  const locale = useLocale();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const t = useTranslations("LanguageSwitcher");

  // CMS routes provide their own slug-aware language links.
  if (pathname !== "/") return null;

  return (
    <nav aria-label={t("label")} className="flex flex-wrap items-center gap-2">
      {SITE_LOCALES.map((target) => {
        const active = target === locale;

        return (
          <Link
            key={target}
            href={{
              pathname,
              query: searchParams.toString(),
            }}
            locale={target}
            lang={target}
            aria-current={active ? "page" : undefined}
            prefetch={false}
            className={
              active
                ? "rounded-md border bg-primary px-3 py-2 text-sm font-medium text-primary-foreground"
                : "rounded-md border px-3 py-2 text-sm hover:bg-accent"
            }
          >
            {SITE_LOCALE_LABELS[target]}
          </Link>
        );
      })}
    </nav>
  );
}
