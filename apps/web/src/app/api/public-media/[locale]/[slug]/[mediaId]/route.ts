import { publicPageParamsSchema } from "@corporate-web/contracts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function fail(status: number) {
  return new Response(null, { status, headers });
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ locale: string; slug: string; mediaId: string }> },
) {
  const { locale, slug, mediaId } = await params;
  const page = publicPageParamsSchema.safeParse({ locale, slug });
  if (!page.success || !uuid.test(mediaId)) return fail(404);
  try {
    const origin = new URL(process.env.CMS_API_ORIGIN ?? "");
    if (
      !["http:", "https:"].includes(origin.protocol) ||
      origin.username ||
      origin.password ||
      origin.pathname !== "/" ||
      origin.search ||
      origin.hash
    )
      return fail(503);
    const path = `/api/v1/public/pages/${page.data.locale}/${page.data.slug}/media/${mediaId.toLowerCase()}`;
    const upstream = await fetch(new URL(path, origin), {
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "image/webp" },
      signal: AbortSignal.timeout(20000),
    });
    if (!upstream.ok) {
      await upstream.body?.cancel();
      return fail(upstream.status === 404 ? 404 : upstream.status === 429 ? 429 : 503);
    }
    const length = upstream.headers.get("content-length");
    if (
      !upstream.body ||
      upstream.headers.get("content-type") !== "image/webp" ||
      !length ||
      !/^[1-9]\d*$/.test(length) ||
      Number(length) > 8 * 1024 * 1024
    ) {
      await upstream.body?.cancel();
      return fail(503);
    }
    return new Response(upstream.body, {
      headers: {
        ...headers,
        "Content-Type": "image/webp",
        "Content-Length": length,
        "Content-Disposition": "inline",
      },
    });
  } catch {
    return fail(503);
  }
}
