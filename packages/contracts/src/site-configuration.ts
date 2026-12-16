import { z } from "zod";

// Reserved key: only the dedicated configuration writer may mutate this row.
export const SITE_CONFIGURATION_KEY = "site.configuration";
export const siteConfigurationVersionSchema = z.number().int().min(0).max(2147483646);
const shortText = z.string().trim().min(1).max(160);
const longText = z.string().trim().min(1).max(500);
const localizedName = z.object({ en: shortText, tr: shortText }).strict();
const localizedText = z.object({ en: longText, tr: longText }).strict();
const mediaId = z.string().uuid().nullable();
export const siteThemeSchema = z.enum(["system", "light", "dark"]);
export const siteSocialPlatformSchema = z.enum([
  "linkedin",
  "instagram",
  "facebook",
  "x",
  "youtube",
  "github",
]);
export const siteSocialUrlSchema = z
  .string()
  .max(2048)
  .refine((value) => {
    if (!value.startsWith("https://")) return false;

    if (
      Array.from(value).some((character) => {
        const code = character.charCodeAt(0);
        return code <= 32 || code === 127 || code === 92;
      })
    ) {
      return false;
    }

    const authority = value.slice(8).split(/[/?#]/, 1)[0];

    return Boolean(authority) && !authority?.includes("@");
  }, "Use an absolute HTTPS URL without credentials or whitespace")
  .pipe(z.string().url());

const socialLinks = z
  .array(
    z
      .object({
        platform: siteSocialPlatformSchema,
        url: siteSocialUrlSchema,
      })
      .strict(),
  )
  .max(6)
  .refine(
    (links) => new Set(links.map(({ platform }) => platform)).size === links.length,
    "Social platforms must be unique",
  );
export const siteConfigurationSchema = z
  .object({
    general: z
      .object({
        siteName: localizedName,
        description: localizedText.nullable(),
      })
      .strict(),
    branding: z
      .object({
        logoMediaId: mediaId,
        faviconMediaId: mediaId,
        theme: siteThemeSchema,
        primaryColor: z
          .string()
          .regex(/^#[0-9a-fA-F]{6}$/)
          .nullable(),
      })
      .strict(),
    company: z
      .object({
        legalName: shortText.nullable(),
        email: z.string().max(254).email().nullable(),
        phone: z
          .string()
          .trim()
          .regex(/^\+?[0-9][0-9 ().-]{4,29}$/)
          .nullable(),
        address: localizedText.nullable(),
        socialLinks,
      })
      .strict(),
  })
  .strict();
export const replaceSiteConfigurationSchema = z
  .object({
    expectedVersion: siteConfigurationVersionSchema,
    configuration: siteConfigurationSchema,
  })
  .strict();
export const siteConfigurationStateSchema = z
  .object({
    version: z.number().int().min(0).max(2147483647),
    configuration: siteConfigurationSchema.nullable(),
  })
  .strict()
  .refine(
    ({ version, configuration }) => (version === 0) === (configuration === null),
    "Unconfigured state must have version zero",
  );
export const siteConfigurationResponseSchema = z
  .object({
    success: z.literal(true),
    data: siteConfigurationStateSchema,
  })
  .strict();
export type SiteConfiguration = z.infer<typeof siteConfigurationSchema>;
export type ReplaceSiteConfiguration = z.infer<typeof replaceSiteConfigurationSchema>;
export type SiteConfigurationState = z.infer<typeof siteConfigurationStateSchema>;
