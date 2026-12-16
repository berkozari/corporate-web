import { robotsText, seoOrigin } from "../../features/seo/seo";
export const dynamic = "force-dynamic";
export function GET() {
  let content = "User-agent: *\nDisallow: /\n";
  try {
    content = robotsText(seoOrigin(), process.env.SITE_INDEXING_ENABLED === "true");
  } catch {
    /* Fail closed for invalid origin. */
  }
  return new Response(content, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
