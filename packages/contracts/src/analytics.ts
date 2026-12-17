import { z } from "zod";
import { siteLocaleSchema } from "./locales.js";
import { siteConsentRecordSchema } from "./legal-consent.js";
import { pageSlugSchema } from "./pages.js";

export const analyticsPageCategorySchema = z.enum([
  "HOME",
  "CMS_PAGE",
  "BLOG_LIST",
  "BLOG_DETAIL",
  "CAREER_LIST",
  "CAREER_DETAIL",
  "CONTACT",
]);
export const analyticsReferrerSchema = z.enum(["DIRECT", "INTERNAL", "EXTERNAL"]);
export const analyticsKindSchema = z.enum([
  "PAGE_VIEW",
  "CONTACT_SUBMITTED",
  "JOB_APPLICATION_SUBMITTED",
]);
export const analyticsEventInputSchema = z
  .strictObject({
    id: z.uuidv4(),
    kind: analyticsKindSchema,
    locale: siteLocaleSchema,
    pageCategory: analyticsPageCategorySchema,
    slug: pageSlugSchema.optional(),
    referrer: analyticsReferrerSchema.optional(),
  })
  .refine((event) => {
    const detail = ["CMS_PAGE", "BLOG_DETAIL", "CAREER_DETAIL"].includes(event.pageCategory);
    if (detail !== (event.slug !== undefined)) return false;
    if (event.kind === "PAGE_VIEW") return event.referrer !== undefined;
    if (event.referrer !== undefined) return false;
    return event.kind === "CONTACT_SUBMITTED"
      ? event.pageCategory === "CONTACT"
      : event.pageCategory === "CAREER_DETAIL";
  }, "Invalid event shape");
export const analyticsIngestSchema = z.strictObject({
  event: analyticsEventInputSchema,
  consent: siteConsentRecordSchema,
});
export type AnalyticsEventInput = z.infer<typeof analyticsEventInputSchema>;
export type AnalyticsPageCategory = z.infer<typeof analyticsPageCategorySchema>;
