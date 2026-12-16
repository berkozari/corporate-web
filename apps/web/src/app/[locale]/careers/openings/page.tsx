import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  siteLocaleSchema,
  publicJobOpeningListQuerySchema,
  jobEmploymentTypeSchema,
  jobWorkplaceTypeSchema,
} from "@corporate-web/contracts";
import { DiscoveryLanguages } from "@/features/blog/components/PublicBlogComponents";
import { queryPath, siteUrl } from "@/features/blog/utils/public-blog-navigation";
import { listJobs } from "@/features/contact-career/services/public-career.api";
import { jobTypeLabel } from "@/features/contact-career/services/job-labels";
export const dynamic = "force-dynamic";
type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const parsed = siteLocaleSchema.safeParse((await params).locale);
  if (!parsed.success) notFound();
  const locale = parsed.data;
  return {
    title: locale === "tr" ? "Kariyer" : "Careers",
    alternates: {
      canonical: siteUrl(`/${locale}/careers/openings`),
      languages: { en: siteUrl("/en/careers/openings"), tr: siteUrl("/tr/careers/openings") },
    },
    ...(Object.keys(await searchParams).length ? { robots: { index: false, follow: true } } : {}),
  };
}
export default async function Careers({ params, searchParams }: Props) {
  const lang = siteLocaleSchema.safeParse((await params).locale);
  if (!lang.success) notFound();
  const locale = lang.data,
    tr = locale === "tr";
  const raw = await searchParams;
  const parsed = publicJobOpeningListQuerySchema.safeParse({
    ...raw,
    locale,
    employmentType: raw.employmentType === "" ? undefined : raw.employmentType,
    workplaceType: raw.workplaceType === "" ? undefined : raw.workplaceType,
  });
  const result = parsed.success ? await listJobs(parsed.data).catch(() => null) : null;
  const filters = parsed.success
    ? {
        employmentType: parsed.data.employmentType,
        workplaceType: parsed.data.workplaceType,
        limit: parsed.data.limit,
      }
    : {};
  const path = `/${locale}/careers/openings`;
  return (
    <main className="mx-auto max-w-5xl space-y-6 px-6 py-10">
      <DiscoveryLanguages
        locale={locale}
        en={queryPath("/en/careers/openings", filters)}
        tr={queryPath("/tr/careers/openings", filters)}
      />
      <h1 className="text-4xl font-bold">{tr ? "Kariyer" : "Careers"}</h1>
      <form method="get" action={path} className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          {tr ? "Çalışma türü" : "Employment type"}
          <select
            name="employmentType"
            defaultValue={filters.employmentType ?? ""}
            className="rounded border p-2"
          >
            <option value="">{tr ? "Tümü" : "All"}</option>
            {jobEmploymentTypeSchema.options.map((item) => (
              <option key={item} value={item}>
                {jobTypeLabel(locale, item)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          {tr ? "Çalışma modeli" : "Workplace type"}
          <select
            name="workplaceType"
            defaultValue={filters.workplaceType ?? ""}
            className="rounded border p-2"
          >
            <option value="">{tr ? "Tümü" : "All"}</option>
            {jobWorkplaceTypeSchema.options.map((item) => (
              <option key={item} value={item}>
                {jobTypeLabel(locale, item)}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="rounded border p-2">
          {tr ? "Filtrele" : "Filter"}
        </button>
        <Link href={path} prefetch={false}>
          {tr ? "Temizle" : "Reset"}
        </Link>
      </form>
      {!result ? (
        <p role="alert">
          {!parsed.success
            ? tr
              ? "Geçersiz filtreler."
              : "Invalid filters."
            : tr
              ? "İlanlar şu anda alınamıyor."
              : "Openings are currently unavailable."}
        </p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            {result.data.map((job) => (
              <article key={job.id} className="space-y-2 rounded-lg border p-4">
                <p className="text-sm">
                  {job.department} · {job.location}
                </p>
                <h2 className="text-xl font-semibold">
                  <Link prefetch={false} href={`${path}/${encodeURIComponent(job.slug)}`}>
                    {job.title}
                  </Link>
                </h2>
                <p>{job.summary}</p>
                <p className="text-sm">
                  {jobTypeLabel(locale, job.employmentType)} ·{" "}
                  {jobTypeLabel(locale, job.workplaceType)}
                </p>
              </article>
            ))}
          </div>
          {!result.data.length && <p>{tr ? "Açık ilan bulunamadı." : "No openings found."}</p>}
          <nav className="flex items-center gap-4" aria-label={tr ? "Sayfalama" : "Pagination"}>
            {result.meta.pagination.hasPreviousPage && (
              <Link
                prefetch={false}
                href={queryPath(path, { ...filters, page: result.meta.pagination.page - 1 })}
              >
                {tr ? "Önceki" : "Previous"}
              </Link>
            )}
            <span>
              {tr ? "Sayfa" : "Page"} {result.meta.pagination.page}
            </span>
            {result.meta.pagination.hasNextPage && result.meta.pagination.page < 1000 && (
              <Link
                prefetch={false}
                href={queryPath(path, { ...filters, page: result.meta.pagination.page + 1 })}
              >
                {tr ? "Sonraki" : "Next"}
              </Link>
            )}
          </nav>
        </>
      )}
    </main>
  );
}
