import { PageAnalytics } from "@/features/analytics/Analytics";
import { PublicPageFrame, PublicPageTitle, PublicNotice } from "@/components/layout/public-content";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { siteLocaleSchema } from "@corporate-web/contracts";
import { DiscoveryLanguages } from "@/features/blog/components/PublicBlogComponents";
import { siteUrl } from "@/features/blog/utils/public-blog-navigation";
import { getJob } from "@/features/contact-career/services/public-career.api";
import { submissionConfig } from "@/features/contact-career/services/submission-config";
import { SubmissionForm } from "@/features/contact-career/components/SubmissionForm";
import { jobTypeLabel } from "@/features/contact-career/services/job-labels";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ locale: string; slug: string }> };
const path = (locale: string, slug: string) =>
  `/${locale}/careers/openings/${encodeURIComponent(slug)}`;
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const job = await getJob(locale, slug);
  if (!job) notFound();
  return {
    title: job.title,
    description: job.summary,
    alternates: {
      canonical: siteUrl(path(locale, slug)),
      languages: {
        en: siteUrl(path("en", locale === "en" ? slug : job.alternateSlug)),
        tr: siteUrl(path("tr", locale === "tr" ? slug : job.alternateSlug)),
      },
    },
  };
}
export default async function CareerDetail({ params }: Props) {
  const { locale, slug } = await params;
  const lang = siteLocaleSchema.safeParse(locale);
  if (!lang.success) notFound();
  const job = await getJob(locale, slug);
  if (!job) notFound();
  const tr = lang.data === "tr",
    config = submissionConfig("career", lang.data);
  return (
    <PublicPageFrame width="reading">
      <PageAnalytics locale={lang.data} category="CAREER_DETAIL" slug={job.slug} />
      <DiscoveryLanguages
        locale={lang.data}
        en={path("en", tr ? job.alternateSlug : job.slug)}
        tr={path("tr", tr ? job.slug : job.alternateSlug)}
      />
      <Link prefetch={false} href={`/${locale}/careers/openings`}>
        {tr ? "← İlanlar" : "← Openings"}
      </Link>
      <PublicPageTitle>{job.title}</PublicPageTitle>
      <p>
        {job.department} · {job.location}
      </p>
      <p>
        {jobTypeLabel(lang.data, job.employmentType)} · {jobTypeLabel(lang.data, job.workplaceType)}
      </p>
      {job.applicationDeadline && (
        <p>
          {tr ? "Son başvuru" : "Deadline"}:{" "}
          <time dateTime={job.applicationDeadline}>
            {new Intl.DateTimeFormat(locale, {
              dateStyle: "medium",
              timeStyle: "short",
              timeZone: "UTC",
            }).format(new Date(job.applicationDeadline))}{" "}
            UTC
          </time>
        </p>
      )}
      <p className="site-lead">{job.summary}</p>
      <div className="site-prose whitespace-pre-wrap">{job.description}</div>
      <h2 className="site-heading">{tr ? "Başvur" : "Apply"}</h2>
      {config ? (
        <div className="site-form-panel">
          <SubmissionForm
            key={job.id}
            locale={lang.data}
            config={config}
            jobId={job.id}
            analyticsSlug={job.slug}
          />
        </div>
      ) : (
        <PublicNotice tone="neutral">
          {tr
            ? "Başvuru formu şu anda kullanılamıyor."
            : "The application form is currently unavailable."}
        </PublicNotice>
      )}
    </PublicPageFrame>
  );
}
