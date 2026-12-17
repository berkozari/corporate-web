import { type NextRequest } from "next/server";
import { analyticsEventInputSchema, siteConsentRecordSchema } from "@corporate-web/contracts";
import { siteApiOrigin } from "@/features/site-configuration/services/public-site.api";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
function result(status: number) {
  return new Response(null, { status, headers });
}
export async function POST(request: NextRequest) {
  // No cross-origin browser submissions and no forwarding of cookies/headers.
  try {
    const origin = new URL(request.headers.get("origin") ?? "");
    if (
      !["http:", "https:"].includes(origin.protocol) ||
      origin.host !== request.headers.get("host") ||
      request.headers.get("sec-fetch-site") !== "same-origin"
    )
      return result(403);
  } catch {
    return result(403);
  }
  if (
    request.nextUrl.search ||
    request.headers.get("content-type") !== "application/json" ||
    (request.headers.get("content-encoding") ?? "identity") !== "identity"
  )
    return result(400);
  try {
    const raw = request.cookies.get("corporate_web_consent")?.value;
    if (!raw || raw.length > 2048) return result(403);
    // Next's cookie parser may already have decoded the value.
    let decoded: unknown;
    try {
      decoded = JSON.parse(raw);
    } catch {
      decoded = JSON.parse(decodeURIComponent(raw));
    }
    const consent = siteConsentRecordSchema.safeParse(decoded);
    if (!consent.success || !consent.data.analytics) return result(403);
    const reader = request.body?.getReader();
    if (!reader) return result(400);
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0,
      text = "";
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 1024) {
          await reader.cancel();
          return result(413);
        }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    } finally {
      reader.releaseLock();
    }
    const event = analyticsEventInputSchema.safeParse(JSON.parse(text));
    if (!event.success) return result(400);
    const upstream = await fetch(new URL("/api/v1/public/analytics/events", siteApiOrigin()), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: event.data, consent: consent.data }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    await upstream.body?.cancel();
    return result(
      [204, 400, 403, 404, 413, 415, 429].includes(upstream.status) ? upstream.status : 503,
    );
  } catch {
    return result(503);
  }
}
