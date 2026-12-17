import { PageAnalytics } from "@/features/analytics/Analytics";
import { PublicPageFrame, PublicPageTitle } from "@/components/layout/public-content";
import type { Metadata } from "next";
import { JsonLd } from "@/features/seo/JsonLd";
import { seoUrl } from "@/features/seo/seo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SITE_LOCALES, SITE_LOCALE_LABELS } from "@corporate-web/contracts";
import { getTranslations } from "next-intl/server";
import { getPublicPage } from "../../../features/pages/services/public-pages.api";
import {
  buildPublicPageMetadata,
  localizedPath,
} from "../../../features/pages/utils/page-metadata";
import { PublicBlock } from "../../../features/pages/components/PublicBlock";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{
    locale: string;
    slug: string;
  }>;
};

async function resolvePage(params: Props["params"]) {
  const { locale, slug } = await params;
  const page = await getPublicPage(locale, slug);

  if (!page) notFound();

  return page;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return buildPublicPageMetadata(await resolvePage(params));
}

export default async function LocalizedPage({ params }: Props) {
  const page = await resolvePage(params);
  const t = await getTranslations("LanguageSwitcher");

  return (
    <PublicPageFrame width="wide">
      <PageAnalytics locale={page.locale} category="CMS_PAGE" slug={page.slug} />
      <JsonLd
        value={{
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: page.title,
          url: seoUrl(localizedPath(page.locale, page.slug)),
          inLanguage: page.locale,
        }}
      />
      <nav aria-label={t("label")} className="flex flex-wrap justify-end gap-2">
        {SITE_LOCALES.map((locale) => {
          const slug = page.alternates[locale];

          if (!slug) return null;

          return (
            <Link
              key={locale}
              href={localizedPath(locale, slug)}
              hrefLang={locale}
              lang={locale}
              prefetch={false}
              aria-current={locale === page.locale ? "page" : undefined}
              className={
                locale === page.locale
                  ? "rounded-md bg-primary px-3 py-2 text-primary-foreground"
                  : "rounded-md border px-3 py-2"
              }
            >
              {SITE_LOCALE_LABELS[locale]}
            </Link>
          );
        })}
      </nav>

      <header className="site-page-heading">
        <PublicPageTitle>{page.title}</PublicPageTitle>
      </header>

      {page.body && <p className="site-prose whitespace-pre-wrap">{page.body}</p>}

      {page.blocks.map((content, index) => (
        <PublicBlock key={index} content={content} locale={page.locale} slug={page.slug} />
      ))}
    </PublicPageFrame>
  );
}
