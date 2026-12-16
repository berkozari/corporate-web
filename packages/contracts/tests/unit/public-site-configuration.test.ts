import { describe, expect, it } from "vitest";
import {
  projectPublicSiteLegal,
  projectPublicSiteSettings,
  publicNavigationExternalHrefSchema,
  publicSiteConfigurationResponseSchema,
  resolvePublicNavigation,
} from "../../src/public-site-configuration.js";
import { navigationItemInputSchema } from "../../src/navigation-management.js";
import { siteConfigurationSchema } from "../../src/site-configuration.js";
import { siteLegalConsentStateSchema } from "../../src/legal-consent.js";
const id = (i: number) => `550e8400-e29b-41d4-a716-${String(i).padStart(12, "0")}`;
const group = (i: number, parent: number | null = null, position = 0) => ({
  id: id(i),
  parentId: parent === null ? null : id(parent),
  position,
  label: `English ${i}`,
  labelTr: `Türkçe ${i}`,
  isEnabled: true,
  targetType: "GROUP",
  pageId: null,
  routeKey: null,
  externalUrl: null,
  openInNewTab: false,
});
const route = (i: number, parent: number | null = null, position = 0, routeKey = "home") => ({
  ...group(i, parent, position),
  targetType: "ROUTE",
  routeKey,
});
const page = (i: number, parent: number | null = null, position = 0) => ({
  ...group(i, parent, position),
  targetType: "PAGE",
  pageId: id(7),
});
const menu = (items: unknown[], isEnabled = true) => ({ items, isEnabled });
const paths = new Map([[id(7), "/en/privacy-policy"]]);
const empty = new Map<string, string>();
const version = "v1-" + "a".repeat(64);
const settings = siteConfigurationSchema.parse({
  general: { siteName: { en: "Example", tr: "Örnek" }, description: null },
  branding: { logoMediaId: id(6), faviconMediaId: id(7), theme: "system", primaryColor: "#123abc" },
  company: {
    legalName: null,
    email: null,
    phone: null,
    address: { en: "Istanbul", tr: "İstanbul" },
    socialLinks: [],
  },
});
const legal = siteLegalConsentStateSchema.parse({
  version: 1,
  configuration: {
    pages: {
      privacyPolicy: id(6),
      cookiePolicy: id(7),
      termsOfUse: null,
      dataProtectionNotice: null,
    },
    availableCategories: { preferences: true, analytics: true, marketing: false },
  },
});
describe("Public configuration resolution", () => {
  it("omits disabled and missing menus", () => {
    expect(resolvePublicNavigation(menu([route(0)], false), "en", empty)).toEqual([]);
    expect(resolvePublicNavigation(null, "en", empty)).toEqual([]);
  });
  it("orders siblings and preserves hierarchy", () => {
    const rows = resolvePublicNavigation(
      menu([route(2, 0), route(1, null, 1), group(0)]),
      "en",
      empty,
    );
    expect(rows.map((r) => r.id)).toEqual([id(0), id(2), id(1)]);
    expect(rows[1]?.parentId).toBe(id(0));
  });
  it("strictly omits missing locale branches", () =>
    expect(
      resolvePublicNavigation(
        menu([{ ...group(0), labelTr: null }, route(1, 0), route(2)]),
        "tr",
        empty,
      ).map((r) => r.id),
    ).toEqual([id(2)]));
  it("prunes disabled ancestors", () =>
    expect(
      resolvePublicNavigation(menu([{ ...group(0), isEnabled: false }, route(1, 0)]), "en", empty),
    ).toEqual([]));
  it("prunes empty groups and unavailable page targets", () =>
    expect(resolvePublicNavigation(menu([group(0), page(1, 0)]), "en", empty)).toEqual([]));
  it("uses only the supplied current localized published path", () => {
    expect(resolvePublicNavigation(menu([page(0)]), "en", paths)[0]?.href).toBe(
      "/en/privacy-policy",
    );
    expect(resolvePublicNavigation(menu([page(0)]), "tr", paths)).toEqual([]);
  });
  it("rejects non-local or malformed published paths", () => {
    for (const href of [
      "//example.com",
      "/tr/policy",
      "/en/../secret",
      "/en/a?b",
      "/en/%2fadmin",
      "/en/policy\n",
    ])
      expect(resolvePublicNavigation(menu([page(0)]), "en", new Map([[id(7), href]]))).toEqual([]);
  });
  it("maps registered application routes", () =>
    expect(
      resolvePublicNavigation(
        menu([
          route(0, null, 0, "home"),
          route(1, null, 1, "blog"),
          route(2, null, 2, "careers"),
          route(3, null, 3, "contact"),
          route(4, null, 4, "search"),
        ]),
        "tr",
        empty,
      ).map((r) => r.href),
    ).toEqual([
      "/tr",
      "/tr/blog",
      "/tr/careers/openings",
      "/tr/contact/form",
      "/tr/search/results",
    ]));
  it("keeps valid external targets and new-tab policy", () =>
    expect(
      resolvePublicNavigation(
        menu([
          {
            ...group(0),
            targetType: "EXTERNAL",
            externalUrl: "https://example.com/path",
            openInNewTab: true,
          },
        ]),
        "en",
        empty,
      )[0],
    ).toMatchObject({ kind: "EXTERNAL", href: "https://example.com/path", openInNewTab: true }));
  it.each([
    "javascript:alert(1)",
    "//example.com",
    "https://@example.com",
    "https://exa\nmple.com",
    "https://example.com\\path",
    "https:///example.com",
  ])("rejects unsafe raw external URL %s", (url) => {
    expect(publicNavigationExternalHrefSchema.safeParse(url).success).toBe(false);
    const item = group(0);
    expect(
      navigationItemInputSchema.safeParse({
        id: item.id,
        parentId: item.parentId,
        label: item.label,
        labelTr: item.labelTr,
        isEnabled: true,
        targetType: "EXTERNAL",
        pageId: null,
        routeKey: null,
        externalUrl: url,
        openInNewTab: true,
      }).success,
    ).toBe(false);
  });
  it("ignores detached cycles and orphaned nodes", () =>
    expect(
      resolvePublicNavigation(menu([route(0, 1), route(1, 0), route(2, 7)]), "en", empty),
    ).toEqual([]));
  it("fails closed on duplicate IDs", () =>
    expect(resolvePublicNavigation(menu([route(0), route(0)]), "en", empty)).toEqual([]));
  it("limits public tree depth", () =>
    expect(
      resolvePublicNavigation(
        menu([route(0), route(1, 0), route(2, 1), route(3, 2)]),
        "en",
        empty,
      ).map((r) => r.id),
    ).toEqual([id(0), id(1), id(2)]));
  it("projects only localized allowed fields and verified media flags", () => {
    const result = projectPublicSiteSettings(settings, "tr", new Set([id(6)]));
    expect(result).toMatchObject({
      siteName: "Örnek",
      company: { address: "İstanbul" },
      branding: { hasLogo: true, hasFavicon: false },
    });
    expect(result?.branding).not.toHaveProperty("logoMediaId");
    expect(result).not.toHaveProperty("general");
  });
  it("does not fabricate missing settings", () =>
    expect(projectPublicSiteSettings(null, "en", new Set())).toBeNull());
  it("disables optional categories if localized privacy or cookie policy is missing", () =>
    expect(projectPublicSiteLegal(legal, "en", paths, version)).toMatchObject({
      availableCategories: { preferences: false, analytics: false, marketing: false },
      links: [{ kind: "cookiePolicy", href: "/en/privacy-policy" }],
    }));
  it("enables configured categories when both notices are published", () =>
    expect(
      projectPublicSiteLegal(
        legal,
        "en",
        new Map([
          [id(6), "/en/privacy"],
          [id(7), "/en/cookies"],
        ]),
        version,
      ),
    ).toMatchObject({
      policyVersion: version,
      availableCategories: { preferences: true, analytics: true, marketing: false },
    }));
  it("defines a strict public envelope without private setting fields", () => {
    const data = {
      locale: "en",
      settings: null,
      menus: { HEADER: [], FOOTER: [], UTILITY: [] },
      legal: null,
    };
    expect(publicSiteConfigurationResponseSchema.safeParse({ success: true, data }).success).toBe(
      true,
    );
    expect(
      publicSiteConfigurationResponseSchema.safeParse({
        success: true,
        data: { ...data, systemSettings: [] },
      }).success,
    ).toBe(false);
  });
});
