import { cache } from "react";
import { publicPageParamsSchema, publicPageResponseSchema } from "@corporate-web/contracts";

function apiOrigin(): string {
  const value = process.env.CMS_API_ORIGIN;

  if (!value) {
    throw new Error("CMS_API_ORIGIN is required");
  }

  const url = new URL(value);

  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("Invalid CMS_API_ORIGIN");
  }

  return url.origin;
}

// Shared by generateMetadata and the page within a render.
export const getPublicPage = cache(async (locale: string, slug: string) => {
  const parsed = publicPageParamsSchema.safeParse({
    locale,
    slug,
  });

  if (!parsed.success) return null;

  const endpoint = new URL(
    `/api/v1/public/pages/${parsed.data.locale}/${parsed.data.slug}`,
    apiOrigin(),
  );

  const response = await fetch(endpoint, {
    cache: "no-store",
    redirect: "error",
    headers: {
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(10000),
  });

  if (response.status === 404) return null;

  if (!response.ok) {
    throw new Error("Public content API unavailable");
  }

  const page = publicPageResponseSchema.parse(await response.json()).data;

  if (page.locale !== parsed.data.locale || page.slug !== parsed.data.slug) {
    throw new Error("Unexpected public content response");
  }

  return page;
});
