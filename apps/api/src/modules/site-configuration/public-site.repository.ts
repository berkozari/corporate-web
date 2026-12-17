import { createHash } from "node:crypto";
import {
  projectPublicSiteSettings,
  projectPublicSiteLegal,
  publicSiteConfigurationResponseSchema,
  resolvePublicNavigation,
  siteLegalPageKindSchema,
  type SiteLocale,
  type PublicNavigationEntry,
} from "@corporate-web/contracts";
import type { PrismaClient, Prisma } from "../../generated/prisma/client.js";
import { publicPageInclude, resolvePublicVariant } from "../localization/public-page.repository.js";
import { readSiteConfiguration } from "./site-configuration.repository.js";
import { readSiteLegalConsent } from "./site-legal-consent.repository.js";
import { readAuthorizedPublicImage } from "../media/public-image-delivery.js";
import { AppError } from "../../utils/app-error.js";
import { prisma } from "../../lib/prisma.js";
const locations = ["HEADER", "FOOTER", "UTILITY"] as const;
const mediaOwners = {
  logo: "site:configuration:logo",
  favicon: "site:configuration:favicon",
} as const;
type BrandingKind = keyof typeof mediaOwners;
export function policyIdentity(version: number, published: unknown): string {
  return `v1-${createHash("sha256")
    .update(JSON.stringify([version, published]))
    .digest("hex")}`;
}
// Maintain the existing default header only while no header menu exists. An explicitly disabled menu remains empty.
export function defaultHeader(locale: SiteLocale): PublicNavigationEntry[] {
  const items = [
    ["contact/form", "Contact", "İletişim"],
    ["careers/openings", "Careers", "Kariyer"],
    ["blog", "Blog", "Blog"],
    ["search/results", "Search", "Arama"],
  ] as const;
  return items.map(([path, en, tr], i) => ({
    id: `00000000-0000-4000-8000-00000000000${i + 1}`,
    parentId: null,
    kind: "INTERNAL",
    href: `/${locale}/${path}`,
    label: locale === "tr" ? tr : en,
    openInNewTab: false,
  }));
}
async function verifiedBranding(
  tx: Prisma.TransactionClient,
  kind: BrandingKind,
  id: string | null | undefined,
) {
  if (!id) return null;
  const row = await tx.mediaReference.findFirst({
    where: {
      ownerKey: mediaOwners[kind],
      mediaAssetId: id,
      mediaAsset: {
        status: "READY",
        kind: "IMAGE",
        variants: { some: { kind: "MEDIUM", mimeType: "image/webp" } },
      },
    },
    select: { mediaAssetId: true },
  });
  return row?.mediaAssetId ?? null;
}
async function readPublishedSitePages(tx: Prisma.TransactionClient, ids: Set<string>) {
  if (ids.size === 0) return [];
  // Reuse the same materialized published read model and validation as the public page endpoint.
  return tx.page.findMany({
    where: { id: { in: [...ids] }, status: "PUBLISHED", publishedAt: { not: null } },
    include: {
      ...publicPageInclude,
      revisions: {
        where: { state: "PUBLISHED" },
        orderBy: [{ publishedAt: "desc" }, { number: "desc" }],
        take: 1,
        select: { id: true },
      },
    },
  });
}
function projectSitePageState(
  pages: Awaited<ReturnType<typeof readPublishedSitePages>>,
  legal: Awaited<ReturnType<typeof readSiteLegalConsent>>,
  locale: SiteLocale,
) {
  const paths = new Map<string, string>();
  const policyPages = new Map<string, unknown>();
  const legalIds = new Set(
    Object.values(legal.configuration?.pages ?? {}).flatMap((id) => (id ? [id.toLowerCase()] : [])),
  );
  for (const page of pages) {
    const isLegal = legalIds.has(page.id);
    const en = isLegal || locale === "en" ? resolvePublicVariant(page, "en") : null;
    const tr = isLegal || locale === "tr" ? resolvePublicVariant(page, "tr") : null;
    const variant = locale === "en" ? en : tr;
    if (variant) paths.set(page.id, `/${locale}/${variant.slug}`);
    if (isLegal) policyPages.set(page.id, [page.revisions[0]?.id ?? null, en, tr]);
  }
  const policy = policyIdentity(
    legal.version,
    siteLegalPageKindSchema.options.map((kind) => {
      const id = legal.configuration?.pages[kind]?.toLowerCase() ?? null;
      return [kind, id, id ? (policyPages.get(id) ?? null) : null];
    }),
  );
  return { paths, legal: projectPublicSiteLegal(legal, locale, paths, policy) };
}
// Consent is always resolved from an authoritative database snapshot. Navigation and branding
// are unrelated to the policy and must not be loaded for analytics ingestion.
export async function resolvePublicLegalInTransaction(
  tx: Prisma.TransactionClient,
  locale: SiteLocale,
) {
  const legal = await readSiteLegalConsent(tx);
  const ids = new Set<string>();
  for (const id of Object.values(legal.configuration?.pages ?? {}))
    if (id) ids.add(id.toLowerCase());
  return projectSitePageState(await readPublishedSitePages(tx, ids), legal, locale).legal;
}
export function resolvePublicLegal(db: PrismaClient, locale: SiteLocale) {
  return db.$transaction((tx) => resolvePublicLegalInTransaction(tx, locale), {
    isolationLevel: "RepeatableRead",
  });
}
export async function resolvePublicSiteInTransaction(
  tx: Prisma.TransactionClient,
  locale: SiteLocale,
) {
  const site = await readSiteConfiguration(tx);
  const legal = await readSiteLegalConsent(tx);
  const menus = await tx.menu.findMany({
    select: {
      location: true,
      isEnabled: true,
      items: {
        take: 101,
        select: {
          id: true,
          parentId: true,
          pageId: true,
          targetType: true,
          label: true,
          routeKey: true,
          externalUrl: true,
          position: true,
          isEnabled: true,
          openInNewTab: true,
          translations: { where: { locale: "tr" }, select: { label: true } },
        },
      },
    },
  });
  const ids = new Set<string>();
  for (const menu of menus)
    if (menu.isEnabled && menu.items.length <= 100)
      for (const item of menu.items) if (item.pageId) ids.add(item.pageId);
  for (const id of Object.values(legal.configuration?.pages ?? {}))
    if (id) ids.add(id.toLowerCase());
  const { paths, legal: publicLegal } = projectSitePageState(
    await readPublishedSitePages(tx, ids),
    legal,
    locale,
  );
  const logo = await verifiedBranding(tx, "logo", site.configuration?.branding.logoMediaId);
  const favicon = await verifiedBranding(
    tx,
    "favicon",
    site.configuration?.branding.faviconMediaId,
  );
  const result = {
    HEADER: [] as PublicNavigationEntry[],
    FOOTER: [] as PublicNavigationEntry[],
    UTILITY: [] as PublicNavigationEntry[],
  };
  for (const location of locations) {
    const menu = menus.find((m) => m.location === location);
    result[location] =
      !menu && location === "HEADER"
        ? defaultHeader(locale)
        : resolvePublicNavigation(
            menu
              ? {
                  isEnabled: menu.isEnabled,
                  items: menu.items.map(({ translations, ...item }) => ({
                    ...item,
                    labelTr: translations[0]?.label ?? null,
                  })),
                }
              : null,
            locale,
            paths,
          );
  }
  const settings = projectPublicSiteSettings(
    site.configuration,
    locale,
    new Set([logo, favicon].filter((id): id is string => id !== null)),
  );
  // Verify each role individually, including when the same asset is selected for both roles.
  if (settings) {
    settings.branding.hasLogo = logo !== null;
    settings.branding.hasFavicon = favicon !== null;
  }
  return publicSiteConfigurationResponseSchema.parse({
    success: true,
    data: {
      locale,
      settings,
      menus: result,
      legal: publicLegal,
    },
  }).data;
}
export function resolvePublicSite(db: PrismaClient, locale: SiteLocale) {
  return db.$transaction((tx) => resolvePublicSiteInTransaction(tx, locale), {
    isolationLevel: "RepeatableRead",
  });
}
async function currentBranding(kind: BrandingKind) {
  return prisma.$transaction(
    async (tx) => {
      const state = await readSiteConfiguration(tx);
      return verifiedBranding(
        tx,
        kind,
        kind === "logo"
          ? state.configuration?.branding.logoMediaId
          : state.configuration?.branding.faviconMediaId,
      );
    },
    { isolationLevel: "RepeatableRead" },
  );
}
export async function readPublicBranding(kind: BrandingKind): Promise<Buffer> {
  const id = await currentBranding(kind);
  if (!id) throw new AppError("Branding not found", 404, "NOT_FOUND");
  const bytes = await readAuthorizedPublicImage(id);
  if ((await currentBranding(kind)) !== id)
    throw new AppError("Branding not found", 404, "NOT_FOUND");
  return bytes;
}
