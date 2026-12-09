# ADR 0065 — Localized routing

## Status

Accepted for CORP-008.4.

## Decision

- Use locale-prefixed public routes for all supported locales.
- Use shared contracts as the source of supported locales.
- Preserve English as the default locale.
- Use Next.js Proxy and next-intl routing integration.
- Resolve locale identity from the root route parameter.
- Reject unsupported locale values.
- Disable browser language negotiation and locale cookies.
- Preserve query parameters during language switching.
- Use accessible links with native language labels.
- Generate static parameters for supported locales.
- Provide localized not-found content.
- Exclude framework assets and API routes from locale routing.
- Defer alternate links and localized metadata until
  the localized SEO and slug policy is implemented.

## Consequences

The public home page is available under /en and /tr.

Requests without a locale prefix are redirected to the
default locale.

The URL is the source of truth for the selected language.

Language switching currently preserves the internal
pathname. Database-managed localized slug mapping
will be implemented separately.

Unknown routes must not render valid CMS content.

No database changes or translation API changes are introduced.
