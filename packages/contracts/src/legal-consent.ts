import { z } from "zod";

export const SITE_LEGAL_CONSENT_KEY = "site.legalConsent";
export const SITE_CONSENT_MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000;
const pageId = z.uuid().nullable();
export const siteLegalPageKindSchema = z.enum([
  "privacyPolicy",
  "cookiePolicy",
  "termsOfUse",
  "dataProtectionNotice",
]);
export const siteOptionalConsentSchema = z.strictObject({
  preferences: z.boolean(),
  analytics: z.boolean(),
  marketing: z.boolean(),
});
export const siteLegalConsentConfigurationSchema = z.strictObject({
  pages: z.strictObject({
    privacyPolicy: pageId,
    cookiePolicy: pageId,
    termsOfUse: pageId,
    dataProtectionNotice: pageId,
  }),
  availableCategories: siteOptionalConsentSchema,
});
export const replaceSiteLegalConsentSchema = z.strictObject({
  expectedVersion: z.number().int().min(0).max(2147483646),
  configuration: siteLegalConsentConfigurationSchema,
});
export const siteLegalConsentStateSchema = z
  .strictObject({
    version: z.number().int().min(0).max(2147483647),
    configuration: siteLegalConsentConfigurationSchema.nullable(),
  })
  .refine(
    ({ version, configuration }) => (version === 0) === (configuration === null),
    "Missing configuration requires version zero",
  );
export const siteLegalConsentResponseSchema = z.strictObject({
  success: z.literal(true),
  data: siteLegalConsentStateSchema,
});
export const siteConsentPolicyVersionSchema = z
  .string()
  .length(67)
  .regex(/^v1-[a-f0-9]{64}$/);
export const siteConsentRecordSchema = z.strictObject({
  policyVersion: siteConsentPolicyVersionSchema,
  decidedAt: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  necessary: z.literal(true),
  preferences: z.boolean(),
  analytics: z.boolean(),
  marketing: z.boolean(),
});
export type SiteLegalConsentConfiguration = z.infer<typeof siteLegalConsentConfigurationSchema>;
export type SiteLegalConsentState = z.infer<typeof siteLegalConsentStateSchema>;
export type SiteOptionalConsent = z.infer<typeof siteOptionalConsentSchema>;
export type SiteConsentRecord = z.infer<typeof siteConsentRecordSchema>;
export function defaultSiteConsent(): SiteOptionalConsent & { necessary: true } {
  return { necessary: true, preferences: false, analytics: false, marketing: false };
}
// A new policy revision, expired/corrupt record, or unavailable policy always fails closed.
export function resolveSiteConsent(
  input: unknown,
  policyVersion: string | null,
  available: SiteOptionalConsent,
  nowMs: number,
) {
  const parsed = siteConsentRecordSchema.safeParse(input);
  if (
    !parsed.success ||
    parsed.data.policyVersion !== policyVersion ||
    !Number.isSafeInteger(nowMs) ||
    nowMs < parsed.data.decidedAt ||
    nowMs - parsed.data.decidedAt >= SITE_CONSENT_MAX_AGE_MS
  ) {
    return { requiresChoice: true, categories: defaultSiteConsent() };
  }
  const record = parsed.data;
  return {
    requiresChoice: false,
    categories: {
      necessary: true as const,
      preferences: record.preferences && available.preferences,
      analytics: record.analytics && available.analytics,
      marketing: record.marketing && available.marketing,
    },
  };
}
export function createSiteConsentRecord(
  policyVersion: string,
  requested: SiteOptionalConsent,
  available: SiteOptionalConsent,
  nowMs: number,
): SiteConsentRecord {
  return siteConsentRecordSchema.parse({
    policyVersion,
    decidedAt: nowMs,
    necessary: true,
    preferences: requested.preferences && available.preferences,
    analytics: requested.analytics && available.analytics,
    marketing: requested.marketing && available.marketing,
  });
}
