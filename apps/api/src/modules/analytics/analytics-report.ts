import {
  analyticsReportSchema,
  analyticsPageCategorySchema,
  analyticsReferrerSchema,
  SITE_LOCALES,
  type AnalyticsReport,
  type AnalyticsReportQuery,
} from "@corporate-web/contracts";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
export type GroupRow = {
  day: string;
  kind: string;
  locale: string;
  category: string;
  referrer: string | null;
  n: bigint;
};
export type ContentRow = { category: string; contentId: string; n: bigint };
export function reportBounds(query: AnalyticsReportQuery) {
  const start = new Date(`${query.from}T00:00:00.000Z`);
  const end = new Date(Date.parse(query.to) + 86_400_000);
  return { start, end };
}
export function assembleAnalyticsReport(
  query: AnalyticsReportQuery,
  groups: GroupRow[],
  top: ContentRow[],
  retainedSubmissions: AnalyticsReport["retainedSubmissions"],
): AnalyticsReport {
  const { start, end } = reportBounds(query);
  const daily = new Map<string, AnalyticsReport["daily"][number]>();
  for (let time = start.getTime(); time < end.getTime(); time += 86_400_000) {
    const day = new Date(time).toISOString().slice(0, 10);
    daily.set(day, { day, pageViews: 0, contactEvents: 0, applicationEvents: 0 });
  }
  const telemetry = { pageViews: 0, contactEvents: 0, applicationEvents: 0 };
  const locales = SITE_LOCALES.filter((locale) => !query.locale || locale === query.locale).map(
    (locale) => ({ locale, views: 0 }),
  );
  const categories = analyticsPageCategorySchema.options.map((category) => ({
    category,
    views: 0,
  }));
  const referrers = analyticsReferrerSchema.options.map((referrer) => ({ referrer, views: 0 }));
  for (const row of groups) {
    const day = daily.get(row.day);
    if (!day) throw new Error("Unexpected analytics report day");
    const n = Number(row.n);
    if (row.kind === "PAGE_VIEW") {
      day.pageViews += n;
      telemetry.pageViews += n;
      const locale = locales.find((item) => item.locale === row.locale);
      const category = categories.find((item) => item.category === row.category);
      const referrer = referrers.find((item) => item.referrer === row.referrer);
      if (!locale || !category || !referrer) throw new Error("Unexpected analytics dimension");
      locale.views += n;
      category.views += n;
      referrer.views += n;
    } else if (row.kind === "CONTACT_SUBMITTED") {
      day.contactEvents += n;
      telemetry.contactEvents += n;
    } else if (row.kind === "JOB_APPLICATION_SUBMITTED") {
      day.applicationEvents += n;
      telemetry.applicationEvents += n;
    } else throw new Error("Unexpected analytics event kind");
  }
  return analyticsReportSchema.parse({
    from: query.from,
    to: query.to,
    locale: query.locale ?? null,
    telemetry,
    retainedSubmissions,
    daily: [...daily.values()],
    locales,
    categories,
    referrers,
    topContent: top.map((row) => ({
      category: row.category,
      contentId: row.contentId,
      views: Number(row.n),
    })),
  });
}
// Keep the benchmark and runtime SQL identical apart from the optional locale predicate.
export function analyticsReportStatements(query: AnalyticsReportQuery, legacyPredicate = false) {
  const { start, end } = reportBounds(query);
  const locale = query.locale ?? null;
  const localeFilter = legacyPredicate
    ? Prisma.sql`AND (${locale}::text IS NULL OR locale = ${locale}::text)`
    : locale === null
      ? Prisma.empty
      : Prisma.sql`AND locale = ${locale}::text`;
  return {
    groups: Prisma.sql`SELECT to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, kind::text AS kind, locale, page_category AS category, referrer, count(*) AS n FROM analytics_events WHERE occurred_at >= ${start}::timestamptz AND occurred_at < ${end}::timestamptz AND page_category IS NOT NULL ${localeFilter} GROUP BY 1,2,3,4,5 ORDER BY 1`,
    top: Prisma.sql`SELECT page_category AS category, content_id AS "contentId", count(*) AS n FROM analytics_events WHERE occurred_at >= ${start}::timestamptz AND occurred_at < ${end}::timestamptz AND kind = 'PAGE_VIEW' AND page_category IN ('CMS_PAGE','BLOG_DETAIL','CAREER_DETAIL') AND content_id IS NOT NULL ${localeFilter} GROUP BY 1,2 ORDER BY n DESC, category ASC, "contentId" ASC LIMIT 20`,
  };
}
// Read-only, bounded grouped output; no individual event or submission is returned.
export async function readAnalyticsReport(
  tx: Prisma.TransactionClient,
  query: AnalyticsReportQuery,
): Promise<AnalyticsReport> {
  const { start, end } = reportBounds(query);
  const statements = analyticsReportStatements(query);
  const groups = await tx.$queryRaw<GroupRow[]>(statements.groups);
  const top = await tx.$queryRaw<ContentRow[]>(statements.top);
  const where = {
    createdAt: { gte: start, lt: end },
    ...(query.locale ? { locale: query.locale } : {}),
  };
  const contacts = await tx.contactSubmission.count({ where });
  const applications = await tx.jobApplication.count({ where });
  return assembleAnalyticsReport(query, groups, top, { contacts, applications });
}
export function getAnalyticsReport(db: PrismaClient, query: AnalyticsReportQuery) {
  return db.$transaction((tx) => readAnalyticsReport(tx, query), {
    isolationLevel: "RepeatableRead",
    timeout: 15_000,
  });
}
