import { previewResolveSchema, revisionPreviewResponseSchema } from "@corporate-web/contracts";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "Referrer-Policy": "no-referrer",
};
function fail(status: number) {
  return Response.json({ success: false, message: "Preview unavailable" }, { status, headers });
}
export async function POST(request: Request) {
  if (
    request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json"
  )
    return fail(415);
  if (!request.body) return fail(400);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 1024) {
        await reader.cancel();
        return fail(413);
      }
      chunks.push(value);
    }
    const input = previewResolveSchema.safeParse(
      JSON.parse(Buffer.concat(chunks).toString("utf8")),
    );
    if (!input.success) return fail(400);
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
    const upstream = await fetch(new URL("/api/v1/preview/resolve", origin), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input.data),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!upstream.ok)
      return fail(upstream.status === 404 ? 404 : upstream.status === 429 ? 429 : 503);
    const result = revisionPreviewResponseSchema.safeParse(await upstream.json());
    if (!result.success || result.data.data.locale !== input.data.locale) return fail(503);
    return Response.json(result.data, { headers });
  } catch {
    return fail(400);
  }
}
