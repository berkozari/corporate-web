import { z } from "zod";
import { createApiSuccessSchema } from "./common/api-response.js";
import { siteLocaleSchema } from "./locales.js";
import { analyticsPageCategorySchema, analyticsReferrerSchema } from "./analytics.js";
const dayMs = 86_400_000;
export const analyticsReportDateSchema = z.iso
  .date()
  .refine((value) => value >= "2000-01-01" && value <= "2099-12-31");
export const analyticsReportQuerySchema = z
  .strictObject({
    from: analyticsReportDateSchema,
    to: analyticsReportDateSchema,
    locale: siteLocaleSchema.optional(),
  })
  .refine(
    ({ from, to }) => {
      const days = (Date.parse(to) - Date.parse(from)) / dayMs + 1;
      return days >= 1 && days <= 90;
    },
    { message: "Choose an inclusive date range of 1 to 90 days", path: ["to"] },
  );
export type AnalyticsReportQuery = z.infer<typeof analyticsReportQuerySchema>;
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const telemetryShape = { pageViews: count, contactEvents: count, applicationEvents: count };
export const analyticsReportSchema = z.strictObject({
  from: analyticsReportDateSchema,
  to: analyticsReportDateSchema,
  locale: siteLocaleSchema.nullable(),
  telemetry: z.strictObject(telemetryShape),
  retainedSubmissions: z.strictObject({ contacts: count, applications: count }),
  daily: z
    .array(z.strictObject({ day: analyticsReportDateSchema, ...telemetryShape }))
    .min(1)
    .max(90),
  locales: z.array(z.strictObject({ locale: siteLocaleSchema, views: count })).max(2),
  categories: z
    .array(z.strictObject({ category: analyticsPageCategorySchema, views: count }))
    .max(7),
  referrers: z.array(z.strictObject({ referrer: analyticsReferrerSchema, views: count })).max(3),
  topContent: z
    .array(
      z.strictObject({
        category: z.enum(["CMS_PAGE", "BLOG_DETAIL", "CAREER_DETAIL"]),
        contentId: z.uuid(),
        views: count,
      }),
    )
    .max(20),
});
export type AnalyticsReport = z.infer<typeof analyticsReportSchema>;
export const analyticsReportResponseSchema = createApiSuccessSchema(analyticsReportSchema);
