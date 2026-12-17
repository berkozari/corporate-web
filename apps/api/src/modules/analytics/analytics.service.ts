import {
  resolveSiteConsent,
  type AnalyticsEventInput,
  type PublicSiteLegal,
  type SiteConsentRecord,
} from "@corporate-web/contracts";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { publicPageInclude, resolvePublicVariant } from "../localization/public-page.repository.js";
import { PublicBlogRepository } from "../blog/public-blog.repository.js";
import { JobOpeningRepository } from "../career/job-opening.repository.js";
import { resolvePublicSite } from "../site-configuration/public-site.repository.js";
import { AppError } from "../../utils/app-error.js";

export interface AnalyticsDependencies {
  legal(locale: AnalyticsEventInput["locale"]): Promise<PublicSiteLegal | null>;
  content(event: AnalyticsEventInput): Promise<string | null>;
  write(event: AnalyticsEventInput, contentId: string | null): Promise<void>;
}
export async function collectAnalytics(
  deps: AnalyticsDependencies,
  event: AnalyticsEventInput,
  consent: SiteConsentRecord,
) {
  const legal = await deps.legal(event.locale);
  if (
    !legal ||
    !resolveSiteConsent(consent, legal.policyVersion, legal.availableCategories, Date.now())
      .categories.analytics
  )
    throw new AppError("Analytics consent required", 403, "ANALYTICS_CONSENT_REQUIRED");
  const contentId = await deps.content(event);
  if (event.slug !== undefined && contentId === null)
    throw new AppError("Content not found", 404, "NOT_FOUND");
  await deps.write(event, contentId);
}
export function analyticsDependencies(db: PrismaClient): AnalyticsDependencies {
  return {
    legal: async (locale) => (await resolvePublicSite(db, locale)).legal,
    async content(event) {
      const { locale, slug, pageCategory } = event;
      if (!slug) return null;
      if (pageCategory === "CMS_PAGE") {
        const page = await db.page.findFirst({
          where: {
            status: "PUBLISHED",
            publishedAt: { not: null },
            ...(locale === "en" ? { slug } : { translations: { some: { locale, slug } } }),
          },
          include: publicPageInclude,
        });
        return page && resolvePublicVariant(page, locale)?.slug === slug ? page.id : null;
      }
      if (pageCategory === "BLOG_DETAIL")
        return (await new PublicBlogRepository(db).detail({ locale, slug }))?.id ?? null;
      if (pageCategory === "CAREER_DETAIL")
        return (await new JobOpeningRepository(db).publicDetail(locale, slug)).id;
      return null;
    },
    async write(event, contentId) {
      // Event UUID is random per occurrence, never a visitor/session identifier.
      await db.analyticsEvent.createMany({
        data: [
          {
            id: event.id,
            kind: event.kind,
            locale: event.locale,
            pageCategory: event.pageCategory,
            referrer: event.referrer ?? null,
            contentId,
          },
        ],
        skipDuplicates: true,
      });
    },
  };
}
