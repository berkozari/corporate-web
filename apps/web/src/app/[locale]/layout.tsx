import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { getPublicSite } from "../../features/site-configuration/services/public-site.api";
import { Geist_Mono, Inter } from "next/font/google";
import "../globals.css";
import "../site-design.css";
import "../site-content.css";
import { SiteHeader, SiteFooter } from "../../components/layout/site-shell";
import { cn } from "@/lib/utils";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { routing } from "../../i18n/routing";
import { AnalyticsProvider } from "@/features/analytics/Analytics";

const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter" });

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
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
  return (
    <html
      lang={locale}
      data-site-theme={theme}
      className={cn(inter.variable, geistMono.variable, theme === "dark" && "dark")}
      style={style}
    >
      <body className="site-shell antialiased">
        <NextIntlClientProvider>
          <AnalyticsProvider legal={site?.legal ?? null}>
            <SiteHeader
              locale={lang}
              settings={settings}
              header={site?.menus.HEADER ?? []}
              utility={site?.menus.UTILITY ?? []}
            />
            <div id="site-content" tabIndex={-1} className="site-content">
              {children}
            </div>
            <SiteFooter
              locale={lang}
              settings={settings}
              entries={site?.menus.FOOTER ?? []}
              legal={site?.legal}
            />
          </AnalyticsProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
