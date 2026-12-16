import { z } from "zod";
import {
  NAVIGATION_MAX_DEPTH,
  NAVIGATION_MAX_ITEMS,
  navigationItemInputSchema,
  navigationExternalUrlSchema,
  type NavigationItemInput,
} from "./navigation-management.js";
import {
  siteThemeSchema,
  siteSocialPlatformSchema,
  siteSocialUrlSchema,
  type SiteConfiguration,
} from "./site-configuration.js";
import {
  siteLegalPageKindSchema,
  siteOptionalConsentSchema,
  siteConsentPolicyVersionSchema,
  type SiteLegalConsentState,
} from "./legal-consent.js";

const localeSchema = z.enum(["en", "tr"]);
type Locale = z.infer<typeof localeSchema>;
const routePaths = {
  home: "",
  blog: "/blog",
  careers: "/careers/openings",
  contact: "/contact/form",
  search: "/search/results",
} as const;
const localPagePath = /^\/(?:en|tr)(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?$/;
const isLocalPagePath = (value: string) => value === value.trim() && localPagePath.test(value);
const internalHref = z
  .string()
  .max(180)
  .refine(
    (v) =>
      v === v.trim() &&
      (isLocalPagePath(v) ||
        /^\/(?:en|tr)\/(?:careers\/openings|contact\/form|search\/results)$/.test(v)),
  );
export const publicNavigationExternalHrefSchema = navigationExternalUrlSchema;
const entryBase = z.strictObject({
  id: z.uuid(),
  parentId: z.uuid().nullable(),
  label: z.string().min(1).max(160),
});
export const publicNavigationEntrySchema = z.discriminatedUnion("kind", [
  entryBase.extend({ kind: z.literal("GROUP"), href: z.null(), openInNewTab: z.literal(false) }),
  entryBase.extend({
    kind: z.literal("INTERNAL"),
    href: internalHref,
    openInNewTab: z.literal(false),
  }),
  entryBase.extend({
    kind: z.literal("EXTERNAL"),
    href: publicNavigationExternalHrefSchema,
    openInNewTab: z.boolean(),
  }),
]);
export type PublicNavigationEntry = z.infer<typeof publicNavigationEntrySchema>;
type Source = NavigationItemInput & { position: number };
const positioned = z.object({ position: z.number().int().nonnegative() }).passthrough();
function parseItem(raw: unknown): Source | null {
  const parsed = positioned.safeParse(raw);
  if (!parsed.success) return null;
  const { position, ...input } = parsed.data;
  if (
    input["targetType"] === "EXTERNAL" &&
    !publicNavigationExternalHrefSchema.safeParse(input["externalUrl"]).success
  )
    return null;
  const item = navigationItemInputSchema.safeParse(input);
  return item.success ? { ...item.data, position } : null;
}
// The caller must supply canonical paths resolved from CURRENT published revisions in this locale.
// Never build this map from draft slugs, generic settings, or translations without publication checks.
export function resolvePublishedSitePagePath(
  id: string | null,
  locale: Locale,
  publishedPaths: ReadonlyMap<string, string>,
): string | null {
  const href = id ? publishedPaths.get(id.toLowerCase()) : undefined;
  return href &&
    href.length <= 180 &&
    isLocalPagePath(href) &&
    (href === `/${locale}` || href.startsWith(`/${locale}/`))
    ? href
    : null;
}
export function resolvePublicNavigation(
  menu: { isEnabled: boolean; items: readonly unknown[] } | null,
  locale: Locale,
  publishedPaths: ReadonlyMap<string, string>,
): PublicNavigationEntry[] {
  if (!menu?.isEnabled || menu.items.length > NAVIGATION_MAX_ITEMS) return [];
  const children = new Map<string | null, Source[]>();
  const seen = new Set<string>();
  for (const raw of menu.items) {
    const item = parseItem(raw);
    if (!item) continue;
    if (seen.has(item.id)) return [];
    seen.add(item.id);
    const list = children.get(item.parentId) ?? [];
    list.push(item);
    children.set(item.parentId, list);
  }
  for (const list of children.values())
    list.sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  function visit(parentId: string | null, depth: number): PublicNavigationEntry[] {
    if (depth > NAVIGATION_MAX_DEPTH) return [];
    const result: PublicNavigationEntry[] = [];
    for (const item of children.get(parentId) ?? []) {
      const label = locale === "en" ? item.label : item.labelTr;
      if (!item.isEnabled || !label) continue;
      const base = { id: item.id, parentId: item.parentId, label };
      if (item.targetType === "GROUP") {
        const descendants = visit(item.id, depth + 1);
        if (descendants.length)
          result.push({ ...base, kind: "GROUP", href: null, openInNewTab: false }, ...descendants);
        continue;
      }
      if (item.targetType === "EXTERNAL") {
        result.push({
          ...base,
          kind: "EXTERNAL",
          href: item.externalUrl,
          openInNewTab: item.openInNewTab,
        });
      } else {
        const href =
          item.targetType === "PAGE"
            ? resolvePublishedSitePagePath(item.pageId, locale, publishedPaths)
            : `/${locale}${routePaths[item.routeKey]}`;
        if (!href) continue;
        result.push({ ...base, kind: "INTERNAL", href, openInNewTab: false });
      }
      result.push(...visit(item.id, depth + 1));
    }
    return result;
  }
  return visit(null, 1);
}
export const publicLocalizedSiteSettingsSchema = z.strictObject({
  siteName: z.string().min(1).max(160),
  description: z.string().nullable(),
  branding: z.strictObject({
    theme: siteThemeSchema,
    primaryColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .nullable(),
    hasLogo: z.boolean(),
    hasFavicon: z.boolean(),
  }),
  company: z.strictObject({
    legalName: z.string().nullable(),
    email: z.string().nullable(),
    phone: z.string().nullable(),
    address: z.string().nullable(),
    socialLinks: z
      .array(z.strictObject({ platform: siteSocialPlatformSchema, url: siteSocialUrlSchema }))
      .max(6),
  }),
});
export type PublicLocalizedSiteSettings = z.infer<typeof publicLocalizedSiteSettingsSchema>;
export function projectPublicSiteSettings(
  config: SiteConfiguration | null,
  locale: Locale,
  verifiedMedia: ReadonlySet<string>,
): PublicLocalizedSiteSettings | null {
  if (!config) return null;
  const { general, branding, company } = config;
  return {
    siteName: general.siteName[locale],
    description: general.description?.[locale] ?? null,
    branding: {
      theme: branding.theme,
      primaryColor: branding.primaryColor,
      hasLogo: Boolean(
        branding.logoMediaId && verifiedMedia.has(branding.logoMediaId.toLowerCase()),
      ),
      hasFavicon: Boolean(
        branding.faviconMediaId && verifiedMedia.has(branding.faviconMediaId.toLowerCase()),
      ),
    },
    company: {
      legalName: company.legalName,
      email: company.email,
      phone: company.phone,
      address: company.address?.[locale] ?? null,
      socialLinks: company.socialLinks.map(({ platform, url }) => ({ platform, url })),
    },
  };
}
export const publicSiteLegalSchema = z.strictObject({
  policyVersion: siteConsentPolicyVersionSchema,
  availableCategories: siteOptionalConsentSchema,
  links: z.array(z.strictObject({ kind: siteLegalPageKindSchema, href: internalHref })).max(4),
});
export type PublicSiteLegal = z.infer<typeof publicSiteLegalSchema>;
export function projectPublicSiteLegal(
  state: SiteLegalConsentState,
  locale: Locale,
  publishedPaths: ReadonlyMap<string, string>,
  policyVersion: string,
): PublicSiteLegal | null {
  if (!state.configuration || state.version < 1) return null;
  const { pages, availableCategories } = state.configuration;
  const links: PublicSiteLegal["links"] = [];
  for (const kind of siteLegalPageKindSchema.options) {
    const href = resolvePublishedSitePagePath(pages[kind], locale, publishedPaths);
    if (href) links.push({ kind, href });
  }
  // Do not enable optional categories when the localized privacy/cookie notice is missing.
  const policyReady =
    links.some(({ kind }) => kind === "privacyPolicy") &&
    links.some(({ kind }) => kind === "cookiePolicy");
  return {
    policyVersion: siteConsentPolicyVersionSchema.parse(policyVersion),
    availableCategories: policyReady
      ? { ...availableCategories }
      : { preferences: false, analytics: false, marketing: false },
    links,
  };
}
export const publicSiteConfigurationResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.strictObject({
    locale: localeSchema,
    settings: publicLocalizedSiteSettingsSchema.nullable(),
    menus: z.strictObject({
      HEADER: z.array(publicNavigationEntrySchema).max(NAVIGATION_MAX_ITEMS),
      FOOTER: z.array(publicNavigationEntrySchema).max(NAVIGATION_MAX_ITEMS),
      UTILITY: z.array(publicNavigationEntrySchema).max(NAVIGATION_MAX_ITEMS),
    }),
    legal: publicSiteLegalSchema.nullable(),
  }),
});
