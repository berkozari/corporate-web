import type { Metadata } from "next";
import type { PublicPageData, SiteLocale } from "@corporate-web/contracts";

export function localizedPath(locale: SiteLocale, slug: string): string {
  return `/${locale}/${slug}`;
}

function siteOrigin(): string {
  const value = process.env.SITE_ORIGIN;

  if (!value) {
    throw new Error("SITE_ORIGIN is required");
  }

  const url = new URL(value);

  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("Invalid SITE_ORIGIN");
  }

  return url.origin;
}

export function localizedUrl(locale: SiteLocale, slug: string): string {
  return new URL(localizedPath(locale, slug), siteOrigin()).href;
}

export function pageDescription(page: Pick<PublicPageData, "seoDescription" | "body">): string {
  const explicit = page.seoDescription?.trim();

  if (explicit) return explicit;

  const body = page.body.replace(/\s+/g, " ").trim();
  const characters = Array.from(body);

  return characters.length > 160 ? `${characters.slice(0, 159).join("")}…` : body;
}

export function buildPublicPageMetadata(page: PublicPageData): Metadata {
  const canonical = localizedUrl(page.locale, page.slug);
  const title = page.seoTitle?.trim() || page.title;
  const description = pageDescription(page);

  const languages: Record<string, string> = {};

  if (page.alternates.en) {
    languages.en = localizedUrl("en", page.alternates.en);
    languages["x-default"] = languages.en;
  }

  if (page.alternates.tr) {
    languages.tr = localizedUrl("tr", page.alternates.tr);
  }

  return {
    title: { absolute: title },
    description,
    alternates: {
      canonical,
      languages,
    },
    openGraph: {
      type: "website",
      title,
      description,
      url: canonical,
      locale: page.locale === "en" ? "en_US" : "tr_TR",
      alternateLocale:
        page.locale === "en"
          ? page.alternates.tr
            ? ["tr_TR"]
            : []
          : page.alternates.en
            ? ["en_US"]
            : [],
    },
  };
}
