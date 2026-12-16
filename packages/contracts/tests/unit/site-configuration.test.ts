import { describe, expect, it } from "vitest";
import {
  replaceSiteConfigurationSchema,
  siteConfigurationSchema,
  siteConfigurationStateSchema,
  siteSocialUrlSchema,
} from "../../src/site-configuration.js";
const fixture = () => ({
  general: { siteName: { en: "Example", tr: "Örnek" }, description: null },
  branding: { logoMediaId: null, faviconMediaId: null, theme: "system", primaryColor: "#123abc" },
  company: { legalName: null, email: null, phone: null, address: null, socialLinks: [] },
});
describe("Site configuration contracts", () => {
  it("accepts bilingual configuration with optional fields unset", () => {
    expect(siteConfigurationSchema.safeParse(fixture()).success).toBe(true);
  });
  it("rejects unknown fields at every managed section", () => {
    for (const section of ["general", "branding", "company"] as const) {
      const value = fixture();
      expect(
        siteConfigurationSchema.safeParse({
          ...value,
          [section]: { ...value[section], secret: "x" },
        }).success,
      ).toBe(false);
    }
    expect(siteConfigurationSchema.safeParse({ ...fixture(), isPublic: true }).success).toBe(false);
  });
  it("requires both names without implicit fallback", () => {
    const value = fixture();
    expect(
      siteConfigurationSchema.safeParse({
        ...value,
        general: { ...value.general, siteName: { en: "Example", tr: " " } },
      }).success,
    ).toBe(false);
  });
  it("rejects arbitrary theme, CSS and invalid media IDs", () => {
    const value = fixture();
    for (const patch of [
      { theme: "custom" },
      { primaryColor: "url(x)" },
      { logoMediaId: "not-a-uuid" },
    ]) {
      expect(
        siteConfigurationSchema.safeParse({ ...value, branding: { ...value.branding, ...patch } })
          .success,
      ).toBe(false);
    }
  });
  it("accepts valid media IDs", () => {
    const value = fixture();
    expect(
      siteConfigurationSchema.safeParse({
        ...value,
        branding: { ...value.branding, logoMediaId: "550e8400-e29b-41d4-a716-446655440000" },
      }).success,
    ).toBe(true);
  });
  it("rejects invalid contact details", () => {
    const value = fixture();
    for (const patch of [{ email: "invalid" }, { phone: "abc" }]) {
      expect(
        siteConfigurationSchema.safeParse({ ...value, company: { ...value.company, ...patch } })
          .success,
      ).toBe(false);
    }
  });
  it("rejects duplicate social platforms", () => {
    const value = fixture();
    const link = { platform: "linkedin", url: "https://www.linkedin.com/company/example" };
    expect(
      siteConfigurationSchema.safeParse({
        ...value,
        company: { ...value.company, socialLinks: [link, link] },
      }).success,
    ).toBe(false);
  });
  it("accepts an HTTPS link", () => {
    expect(siteSocialUrlSchema.safeParse("https://example.com/profile?q=1").success).toBe(true);
  });
  it.each([
    "http://example.com",
    "javascript:alert(1)",
    "//example.com",
    "https://user:pass@example.com",
    "https://@example.com",
    "https://example.com/a b",
    "https://example.com\\path",
    "https://exa\nmple.com",
    "https://",
    "https:///example.com",
  ])("rejects unsafe link %s", (value) => {
    expect(siteSocialUrlSchema.safeParse(value).success).toBe(false);
  });
  it("validates optimistic concurrency input and rejects unknown fields", () => {
    expect(
      replaceSiteConfigurationSchema.safeParse({ expectedVersion: 0, configuration: fixture() })
        .success,
    ).toBe(true);
    for (const expectedVersion of [-1, 0.5, 2147483647]) {
      expect(
        replaceSiteConfigurationSchema.safeParse({ expectedVersion, configuration: fixture() })
          .success,
      ).toBe(false);
    }
    expect(
      replaceSiteConfigurationSchema.safeParse({
        expectedVersion: 0,
        configuration: fixture(),
        isPublic: true,
      }).success,
    ).toBe(false);
  });
  it("represents missing configuration without fabricated company information", () => {
    expect(
      siteConfigurationStateSchema.safeParse({ version: 0, configuration: null }).success,
    ).toBe(true);
    expect(
      siteConfigurationStateSchema.safeParse({ version: 1, configuration: null }).success,
    ).toBe(false);
    expect(
      siteConfigurationStateSchema.safeParse({ version: 0, configuration: fixture() }).success,
    ).toBe(false);
    expect(
      siteConfigurationStateSchema.safeParse({ version: 1, configuration: fixture() }).success,
    ).toBe(true);
  });
});
