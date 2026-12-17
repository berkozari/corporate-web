# Public website and SEO

The public Next.js application uses localized English and Turkish routes and a publication-aware REST API. Canonical URLs and language alternatives are derived from the configured `SITE_ORIGIN` and published locale variants. Unsupported or unavailable translations do not create fallback alternates.

## Search engine visibility

- Published pages, blog entries and career listings participate in the dynamic sitemap.
- Draft previews, search results and other non-indexable routes use the intended noindex policy.
- Sitemap generation fails closed with HTTP 503 when an upstream source fails or an enumeration limit is exceeded.
- Indexing is disabled by default for local and staging deployments. Enable it only for the intended public origin. Robots directives are not access control.

See [rendering and sitemap decisions](adr/0123-public-seo-rendering.md) and [production infrastructure](production-infrastructure.md). Keep `SITE_ORIGIN` consistent with the actual public host.
