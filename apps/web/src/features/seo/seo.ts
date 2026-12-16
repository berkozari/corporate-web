import type { Metadata } from "next";
import type { SiteLocale } from "@corporate-web/contracts";

export type LocalePaths = Partial<Record<SiteLocale, string>>;
export function seoOrigin(value = process.env.SITE_ORIGIN): string {
  if (!value) throw new Error("SITE_ORIGIN is required");
  const url = new URL(value);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error("Invalid SITE_ORIGIN");
  return url.origin;
}
export function seoUrl(path: string, origin = seoOrigin()): string {
  if (!/^\/(?:en|tr)(?:\/[a-z0-9-]+)*$/.test(path)) throw new Error("Invalid localized SEO path");
  return new URL(path, origin).href;
}
export function languageUrls(paths: LocalePaths, origin = seoOrigin()): Record<string, string> {
  const result: Record<string, string> = {};
  for (const locale of ["en", "tr"] as const) {
    const path = paths[locale];
    if (path) result[locale] = seoUrl(path, origin);
  }
  if (result.en) result["x-default"] = result.en;
  return result;
}
export function homeMetadata(locale: SiteLocale, title: string, description?: string): Metadata {
  const canonical = seoUrl(`/${locale}`);
  return {
    title: { absolute: title },
    description,
    alternates: { canonical, languages: languageUrls({ en: "/en", tr: "/tr" }) },
    openGraph: {
      type: "website",
      title,
      description,
      url: canonical,
      locale: locale === "tr" ? "tr_TR" : "en_US",
      alternateLocale: [locale === "tr" ? "en_US" : "tr_TR"],
    },
  };
}
export function serializeJsonLd(value: Record<string, unknown>): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
function xml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
export function renderSitemap(groups: LocalePaths[], origin = seoOrigin()): string {
  const entries = new Map<string, string>();
  for (const group of groups) {
    const languages = languageUrls(group, origin);
    const links = Object.entries(languages)
      .map(
        ([lang, href]) =>
          `<xhtml:link rel="alternate" hreflang="${xml(lang)}" href="${xml(href)}"/>`,
      )
      .join("");
    for (const locale of ["en", "tr"] as const) {
      const url = languages[locale];
      if (url) {
        const entry = `<url><loc>${xml(url)}</loc>${links}</url>`;
        const previous = entries.get(url);
        if (previous && previous !== entry) throw new Error("Conflicting sitemap alternates");
        entries.set(url, entry);
      }
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${[...entries.values()].join("")}</urlset>`;
}
export function robotsText(origin: string, enabled: boolean): string {
  if (!enabled) return "User-agent: *\nDisallow: /\n";
  return `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`;
}
