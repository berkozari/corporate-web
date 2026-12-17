# ADR 0123 — Publication-safe rendering and technical SEO

Status: Proposed; runtime and browser acceptance pending.

## Decision

Keep dynamic SSR and no-store for publication, discovery, branding and private previews. Existing React request-scoped memoization remains. Static assets retain build caching; no persistent ISR without reliable invalidation. Homepage receives localized canonical, hreflang and WebSite JSON-LD. CMS and blog receive WebPage / BlogPosting JSON-LD using only validated public content. Career retains existing canonical/hreflang; do not claim JobPosting eligibility without employer and job policy review. Serialize JSON-LD with less-than escaping.

A public CMS sitemap projection reuses the actual published locale resolver within a bounded repeatable-read snapshot. Existing blog and career list APIs supply observed locale pairs by public ID. No draft, search, contact (existing noindex), preview, query variants or invented locale links. Sitemap uses no-store, returns 503 on upstream failure or capacity overflow, and never emits a partially successful document. Current bounds: 200 published CMS records, 400 blog results and 500 career results per locale; split/paginate sitemap API before exceeding these limits. Blog and career enumeration is not a cross-request transactional snapshot; concurrent publishing can change list pagination. The CMS route shares the existing public page read budget; review dedicated crawler budgets before scaling. No fabricated lastmod.

Robots discovery requires explicit SITE_INDEXING_ENABLED=true. This is crawler guidance, not authorization or a guarantee of noindex. Keep production access controls for private/staging content. Contact/search and preview retain their existing noindex metadata. Keep locale redirects and 404 routing from next-intl; no invented historical slug mappings or blanket redirect of missing content. Add localized segment error UI with retry and no internal details. Root-layout failures are outside the segment error boundary. No migration or new dependency.

## Verification

Run pnpm public-web:test:seo, regenerate OpenAPI, run workspace verify and real API/Web acceptance. Check canonical, hreflang, safe JSON-LD, sitemap XML, robots and publication/unpublication, language isolation, missing page and upstream failure. Run navigation and site configuration HTTP regression. Test only on local synthetic content. Production SEO audit and CI closure remain public website performance.
