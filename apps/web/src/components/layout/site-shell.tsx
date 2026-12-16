import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import type {
  PublicLocalizedSiteSettings,
  PublicNavigationEntry,
  PublicSiteLegal,
} from "@corporate-web/contracts";
import { SiteNavigation } from "../../features/site-configuration/components/SiteNavigation";
import { CookiePreferences } from "../../features/site-configuration/components/CookiePreferences";
import { LanguageSwitcher } from "./language-switcher";

type Locale = "en" | "tr";
type Settings = PublicLocalizedSiteSettings | null | undefined;
const labels = {
  en: {
    header: "Content",
    utility: "Utility navigation",
    footer: "Footer navigation",
    legal: "Legal pages",
    skip: "Skip to content",
    contact: "Company information",
    social: "Social media",
    privacyPolicy: "Privacy policy",
    cookiePolicy: "Cookie policy",
    termsOfUse: "Terms of use",
    dataProtectionNotice: "Data protection notice",
  },
  tr: {
    header: "İçerik",
    utility: "Yardımcı menü",
    footer: "Alt menü",
    legal: "Hukuki metinler",
    skip: "İçeriğe geç",
    contact: "Şirket bilgileri",
    social: "Sosyal medya",
    privacyPolicy: "Gizlilik politikası",
    cookiePolicy: "Çerez politikası",
    termsOfUse: "Kullanım koşulları",
    dataProtectionNotice: "Aydınlatma metni",
  },
} as const;
const socialLabels = {
  linkedin: "LinkedIn",
  instagram: "Instagram",
  facebook: "Facebook",
  x: "X",
  youtube: "YouTube",
  github: "GitHub",
} as const;

export function SiteHeader({
  locale,
  settings,
  header,
  utility,
}: {
  locale: Locale;
  settings: Settings;
  header: PublicNavigationEntry[];
  utility: PublicNavigationEntry[];
}) {
  const t = labels[locale];
  return (
    <>
      <a href="#site-content" className="site-skip-link">
        {t.skip}
      </a>
      <header className="site-header">
        {utility.length > 0 && (
          <div className="site-utility">
            <div className="site-container">
              <SiteNavigation entries={utility} label={t.utility} variant="inline" />
            </div>
          </div>
        )}
        <div className="site-container site-header-row">
          <Link href={`/${locale}`} prefetch={false} className="site-brand">
            {settings?.branding.hasLogo && (
              <Image
                src="/api/public-branding/logo"
                alt=""
                width={120}
                height={48}
                unoptimized
                className="site-logo"
              />
            )}
            <span>{settings?.siteName ?? "Corporate Web"}</span>
          </Link>
          <SiteNavigation entries={header} label={t.header} variant="header" />
          <Suspense fallback={null}>
            <LanguageSwitcher />
          </Suspense>
        </div>
      </header>
    </>
  );
}

export function SiteFooter({
  locale,
  settings,
  entries,
  legal,
}: {
  locale: Locale;
  settings: Settings;
  entries: PublicNavigationEntry[];
  legal: PublicSiteLegal | null | undefined;
}) {
  const t = labels[locale];
  const company = settings?.company;
  const hasContact = Boolean(
    company && (company.legalName || company.address || company.email || company.phone),
  );
  return (
    <footer className="site-footer">
      <div className="site-container site-footer-grid">
        <section className="site-footer-column" aria-label={t.contact}>
          <Link className="site-footer-brand" href={`/${locale}`} prefetch={false}>
            {settings?.siteName ?? "Corporate Web"}
          </Link>
          {company && hasContact && (
            <div className="space-y-2">
              {company.legalName && <p className="font-medium">{company.legalName}</p>}
              {company.address && (
                <address className="whitespace-pre-wrap not-italic">{company.address}</address>
              )}
              {company.email && <p>{company.email}</p>}
              {company.phone && <p>{company.phone}</p>}
            </div>
          )}
          {company && company.socialLinks.length > 0 && (
            <nav aria-label={t.social}>
              <ul className="site-social-list">
                {company.socialLinks.map((link) => (
                  <li key={link.platform}>
                    <a href={link.url} target="_blank" rel="noopener noreferrer">
                      {socialLabels[link.platform]}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </section>
        <SiteNavigation entries={entries} label={t.footer} variant="footer" />
        {legal && (
          <nav aria-label={t.legal} className="site-footer-column">
            <ul className="site-legal-list">
              {legal.links.map((link) => (
                <li key={link.kind}>
                  <Link href={link.href} prefetch={false}>
                    {t[link.kind]}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
      {legal && (
        <div className="site-container site-consent-area">
          <CookiePreferences key={legal.policyVersion} legal={legal} locale={locale} />
        </div>
      )}
    </footer>
  );
}
