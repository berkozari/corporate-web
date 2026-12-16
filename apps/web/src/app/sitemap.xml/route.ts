import { sitemapGroups } from "../../features/seo/sitemap.api";
import { renderSitemap } from "../../features/seo/seo";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    return new Response(renderSitemap(await sitemapGroups()), {
      headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "no-store" },
    });
  } catch {
    return new Response("Sitemap temporarily unavailable", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
}
