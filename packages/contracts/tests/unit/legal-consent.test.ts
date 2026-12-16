import { describe, expect, it } from "vitest";
import {
  createSiteConsentRecord,
  defaultSiteConsent,
  replaceSiteLegalConsentSchema,
  resolveSiteConsent,
  SITE_CONSENT_MAX_AGE_MS,
  siteLegalConsentStateSchema,
  siteConsentRecordSchema,
} from "../../src/legal-consent.js";
const id = "550e8400-e29b-41d4-a716-446655440000";
const version = "v1-" + "a".repeat(64);
const nextVersion = "v1-" + "b".repeat(64);
const all = { preferences: true, analytics: true, marketing: true };
const none = { preferences: false, analytics: false, marketing: false };
const now = 1800000000000;
const config = {
  pages: { privacyPolicy: id, cookiePolicy: null, termsOfUse: null, dataProtectionNotice: null },
  availableCategories: none,
};
describe("Legal and consent contracts", () => {
  it("accepts optional CMS references and versioned replacement", () =>
    expect(
      replaceSiteLegalConsentSchema.safeParse({ expectedVersion: 0, configuration: config })
        .success,
    ).toBe(true));
  it("rejects raw URLs in legal page references", () =>
    expect(
      replaceSiteLegalConsentSchema.safeParse({
        expectedVersion: 0,
        configuration: {
          ...config,
          pages: { ...config.pages, privacyPolicy: "https://example.com" },
        },
      }).success,
    ).toBe(false));
  it("rejects unknown fields and necessary overrides", () =>
    expect(
      replaceSiteLegalConsentSchema.safeParse({
        expectedVersion: 0,
        configuration: { ...config, availableCategories: { ...none, necessary: false } },
      }).success,
    ).toBe(false));
  it("rejects invalid and overflow write versions", () => {
    for (const expectedVersion of [-1, 0.5, 2147483647])
      expect(
        replaceSiteLegalConsentSchema.safeParse({ expectedVersion, configuration: config }).success,
      ).toBe(false);
  });
  it("represents unconfigured state distinctly", () => {
    expect(siteLegalConsentStateSchema.safeParse({ version: 0, configuration: null }).success).toBe(
      true,
    );
    expect(siteLegalConsentStateSchema.safeParse({ version: 1, configuration: null }).success).toBe(
      false,
    );
    expect(
      siteLegalConsentStateSchema.safeParse({ version: 0, configuration: config }).success,
    ).toBe(false);
  });
  it("defaults all optional categories to off", () =>
    expect(resolveSiteConsent(null, version, all, now)).toEqual({
      requiresChoice: true,
      categories: defaultSiteConsent(),
    }));
  it("respects explicit acceptance", () =>
    expect(
      resolveSiteConsent(createSiteConsentRecord(version, all, all, now), version, all, now),
    ).toEqual({ requiresChoice: false, categories: { necessary: true, ...all } }));
  it("retains explicit rejection without re-prompting", () =>
    expect(
      resolveSiteConsent(createSiteConsentRecord(version, none, all, now), version, all, now),
    ).toEqual({ requiresChoice: false, categories: defaultSiteConsent() }));
  it("never enables an unavailable category", () =>
    expect(
      resolveSiteConsent(createSiteConsentRecord(version, all, all, now), version, none, now)
        .categories,
    ).toEqual(defaultSiteConsent()));
  it("masks unavailable categories when storing a choice", () =>
    expect(createSiteConsentRecord(version, all, none, now)).toMatchObject(none));
  it("requires a new choice after policy revision", () =>
    expect(
      resolveSiteConsent(createSiteConsentRecord(version, all, all, now), nextVersion, all, now),
    ).toEqual({ requiresChoice: true, categories: defaultSiteConsent() }));
  it("requires a new choice when the policy is unavailable", () =>
    expect(
      resolveSiteConsent(createSiteConsentRecord(version, all, all, now), null, all, now)
        .requiresChoice,
    ).toBe(true));
  it("expires old preferences at the age boundary", () =>
    expect(
      resolveSiteConsent(
        createSiteConsentRecord(version, all, all, now),
        version,
        all,
        now + SITE_CONSENT_MAX_AGE_MS,
      ).requiresChoice,
    ).toBe(true));
  it("rejects future-dated preferences", () =>
    expect(
      resolveSiteConsent(createSiteConsentRecord(version, all, all, now + 1), version, all, now)
        .requiresChoice,
    ).toBe(true));
  it("rejects malformed records and a disabled necessary category", () => {
    const record = createSiteConsentRecord(version, all, all, now);
    expect(siteConsentRecordSchema.safeParse({ ...record, necessary: false }).success).toBe(false);
    expect(resolveSiteConsent({ ...record, unknown: true }, version, all, now).categories).toEqual(
      defaultSiteConsent(),
    );
  });
});
