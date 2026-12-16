import { cache } from "react";
import {
  publicJobOpeningListResponseSchema,
  publicJobOpeningDetailResponseSchema,
  publicJobOpeningParamsSchema,
  type PublicJobOpeningListQuery,
} from "@corporate-web/contracts";
function apiOrigin() {
  const url = new URL(process.env.CMS_API_ORIGIN ?? "");
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error("Invalid CMS API origin");
  return url.origin;
}
async function get(path: string, query?: Record<string, string | number | undefined>) {
  const url = new URL(path, apiOrigin());
  for (const [key, value] of Object.entries(query ?? {}))
    if (value !== undefined) url.searchParams.set(key, String(value));
  return fetch(url, {
    cache: "no-store",
    redirect: "error",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(20000),
  });
}
export async function listJobs(query: PublicJobOpeningListQuery) {
  const response = await get("/api/v1/public/job-openings", query);
  if (!response.ok) throw new Error("Career API unavailable");
  const result = publicJobOpeningListResponseSchema.parse(await response.json());
  if (
    result.meta.pagination.page !== query.page ||
    result.meta.pagination.limit !== query.limit ||
    result.data.some((job) => job.locale !== query.locale)
  )
    throw new Error("Unexpected career response");
  return result;
}
export const getJob = cache(async (locale: string, slug: string) => {
  const parsed = publicJobOpeningParamsSchema.safeParse({ locale, slug });
  if (!parsed.success) return null;
  const response = await get(
    `/api/v1/public/job-openings/${parsed.data.locale}/${parsed.data.slug}`,
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Career API unavailable");
  const job = publicJobOpeningDetailResponseSchema.parse(await response.json()).data;
  if (job.locale !== locale || job.slug !== slug) throw new Error("Unexpected job response");
  return job;
});
