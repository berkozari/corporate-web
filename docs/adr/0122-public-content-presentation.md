# ADR 0122 — Public content presentation

## Decision

Reuse the published CMS, blog and career data sources and existing submission/search interfaces. Standardize page landmarks, responsive containers, heading scale, filter controls, feedback, content cards and CMS blocks using public website semantic tokens. Keep route-specific language alternatives and metadata; no new client fetching or persistent cache.

Corporate services and portfolio content continue through published CMS imports and their existing block renderer rather than new public editorial endpoints. The homepage uses the global site configuration established in navigation and site configuration/014.A. This change does not create a separate public home-page CMS binding.

## Verification

Run `pnpm public-web:test:content`, existing shell and consent tests, workspace quality gates and the read-only site HTTP regression. Browser acceptance covers CMS imports and images, blog filtering and detail, career listing/detail and application, contact form and search. Actual form submissions should use only disposable local test records. Do not use production personal data. Cache strategy and SEO changes belong to public website.
