# CORP-008 — Localization & Internationalization

## Scope

| Task   | Deliverable                                    | ADR           |
| ------ | ---------------------------------------------- | ------------- |
| 008.1  | Locale configuration and language architecture | 0062          |
| 008.2  | Translation database models and constraints    | 0063          |
| 008.3  | Next.js next-intl configuration                | 0064          |
| 008.4  | Localized routing and language switcher        | 0065          |
| 008.5  | Content translation CRUD API                   | 0066          |
| 008.6  | Translation management UI                      | 0067          |
| 008.7  | Page builder content localization              | 0068          |
| 008.8  | Localized slugs, metadata and fallback         | 0069          |
| 008.9  | Missing translation and publication validation | 0070          |
| 008.10 | Integration tests and milestone closure        | This document |

## Supported languages

- English (en): default and canonical source content.
- Turkish (tr): independently stored localized content.
- Every public language URL uses a locale prefix.

## Content model

Default content remains in Page and PageBlock.
Non-default content is stored in PageTranslation and
PageBlockTranslation.

Block identity, type, schema version, position and enabled
state are shared between languages.

Localized media references use separate owner keys.

## Publication policy

New publication operations require structurally ready
English and Turkish page content and translations for
all enabled blocks.

Disabled blocks do not require translations.

Page and media locks protect publication validation against
concurrent content changes. Admin readiness reports are
advisory; the write transaction revalidates all requirements.

Existing published records are not automatically rewritten.
Unpublish remains available regardless of readiness.

## Public routing and SEO

The public resolver uses an exact locale and slug match.
Draft and unavailable locale variants return HTTP 404.

There is no automatic cross-language content fallback.
Canonical URLs reference the requested localized page.
Hreflang includes available variants of the same page.
Optional SEO metadata falls back to same-language content.

Persistent server response caching is disabled.

## Verification

Run:

- pnpm verify:corp-008
- pnpm localization:test:metadata
- pnpm localization:verify
- pnpm pages:verify
- Existing page builder and infrastructure regression checks
- Monorepo typecheck, lint, test and build
- Browser acceptance checks
- Git diff validation

The E2E test starts the API and production Next.js on
local ports 4108 and 3108. It requires local PostgreSQL
and Redis and an available production build.

Temporary database fixtures are removed after normal test
completion. Redis rate-limit keys expire naturally.

Record actual test results before merging.

## Known limitations

- Structural readiness is not linguistic quality assurance.
- Public binary media delivery remains deferred.
- Historical slug redirects are not implemented.
- Editorial revision history and optimistic concurrency
  controls remain deferred.
- CMS language switches do not preserve query parameters.
- HTTP E2E checks server-rendered HTML, not browser
  interaction or accessibility.
- Existing in-flight requests and client navigation caches
  can retain previously obtained content.

Static architecture checks are not a substitute for runtime
tests or an independent security assessment.
