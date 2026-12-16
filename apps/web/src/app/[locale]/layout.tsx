import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import type { CSSProperties } from "react";
import { getPublicSite } from "../../features/site-configuration/services/public-site.api";
import { SiteNavigation } from "../../features/site-configuration/components/SiteNavigation";
import { CookiePreferences } from "../../features/site-configuration/components/CookiePreferences";
import { Geist, Geist_Mono, Inter } from "next/font/google";
import "../globals.css";
import { cn } from "@/lib/utils";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { Suspense } from "react";
import { routing } from "../../i18n/routing";
import { LanguageSwitcher } from "../../components/layout/language-switcher";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const site = await getPublicSite(locale);
  return {
    title: site?.settings?.siteName ?? "Corporate Web",
    description: site?.settings?.description ?? undefined,
    icons: {
      icon: site?.settings?.branding.hasFavicon
        ? "/api/public-branding/favicon"
        : "/default-site-favicon.ico",
    },
  };
}
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}
function foreground(hex: string): string {
  const parts = [1, 3, 5].map((i) => {
    const value = parseInt(hex.slice(i, i + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance = (parts[0] ?? 0) * 0.2126 + (parts[1] ?? 0) * 0.7152 + (parts[2] ?? 0) * 0.0722;
  return luminance > 0.179 ? "#000000" : "#FFFFFF";
}
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = await getLocale();
  const lang = locale === "tr" ? "tr" : "en";
  const site = await getPublicSite(lang);
  const settings = site?.settings;
  const color = settings?.branding.primaryColor;
  const style = color
    ? ({ "--primary": color, "--primary-foreground": foreground(color) } as CSSProperties)
    : undefined;
  const theme = settings?.branding.theme ?? "system";
  const company = settings?.company;
  const legalLabels = {
    privacyPolicy: lang === "tr" ? "Gizlilik politikası" : "Privacy policy",
    cookiePolicy: lang === "tr" ? "Çerez politikası" : "Cookie policy",
    termsOfUse: lang === "tr" ? "Kullanım koşulları" : "Terms of use",
    dataProtectionNotice: lang === "tr" ? "Aydınlatma metni" : "Data protection notice",
  };
  return (
    <html
      lang={locale}
      data-site-theme={theme}
      className={cn(
        inter.variable,
        geistSans.variable,
        geistMono.variable,
        theme === "dark" && "dark",
      )}
      style={style}
    >
      <body className="antialiased">
        <NextIntlClientProvider>
          <header className="flex flex-wrap items-start gap-4 border-b px-6 py-4">
            <Link
              href={`/${lang}`}
              prefetch={false}
              className="flex items-center gap-2 font-semibold"
            >
              {settings?.branding.hasLogo && (
                <Image
                  src="/api/public-branding/logo"
                  alt=""
                  width={120}
                  height={48}
                  unoptimized
                  className="max-h-12 w-auto object-contain"
                />
              )}
              {settings?.siteName ?? "Corporate Web"}
            </Link>
            <SiteNavigation
              entries={site?.menus.HEADER ?? []}
              label={lang === "tr" ? "İçerik" : "Content"}
            />
            <SiteNavigation
              entries={site?.menus.UTILITY ?? []}
              label={lang === "tr" ? "Yardımcı menü" : "Utility navigation"}
            />
            <Suspense fallback={null}>
              <LanguageSwitcher />
            </Suspense>
          </header>
          {children}
          <footer className="space-y-3 border-t px-6 py-4">
            <SiteNavigation
              entries={site?.menus.FOOTER ?? []}
              label={lang === "tr" ? "Alt menü" : "Footer navigation"}
            />
            {company && (
              <div className="space-y-1">
                {company.legalName && <p className="font-medium">{company.legalName}</p>}
                {company.address && <address className="not-italic">{company.address}</address>}
                {company.email && <p>{company.email}</p>}
                {company.phone && <p>{company.phone}</p>}
                <div className="flex flex-wrap gap-3">
                  {company.socialLinks.map((link) => (
                    <a
                      key={link.platform}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {link.platform}
                    </a>
                  ))}
                </div>
              </div>
            )}
            {site?.legal && (
              <>
                <nav
                  aria-label={lang === "tr" ? "Hukuki metinler" : "Legal pages"}
                  className="flex flex-wrap gap-3"
                >
                  {site.legal.links.map((link) => (
                    <Link key={link.kind} href={link.href} prefetch={false}>
                      {legalLabels[link.kind]}
                    </Link>
                  ))}
                </nav>
                <CookiePreferences
                  key={site.legal.policyVersion}
                  legal={site.legal}
                  locale={lang}
                />
              </>
            )}
          </footer>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
