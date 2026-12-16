# Navigation, site configuration and consent (CORP-013)

## Management

Use the admin Navigation screen for HEADER, FOOTER and UTILITY menus. Enable a menu explicitly, use PAGE targets by UUID, add both EN and TR labels and save the complete tree. Changes use optimistic concurrency. An explicitly disabled header does not fall back to built-in links.

Use Site Configuration for the bilingual name/description, logo/favicon, theme, color, company and social links. Save the branding form independently from the Legal & Consent form. The legal section accepts CMS page UUIDs for privacy, cookie, terms and data protection notices. Save legal configuration before expecting the public consent panel to appear. Only currently published, valid localized pages resolve. If the localized privacy or cookie policy is unavailable, optional categories are disabled. The visitor can reject optional categories, accept the available categories or save individual preferences. A policy identity change invalidates the old decision. Default preference lifetime is 180 days. Legal text and production compliance are outside this technical milestone.

## API boundaries

| Method   | Endpoint                                    | Access                                |
| -------- | ------------------------------------------- | ------------------------------------- |
| GET/POST | `/api/v1/admin/navigation/menus`            | Authorized admin                      |
| GET/PUT  | `/api/v1/admin/navigation/menus/:id`        | Authorized admin                      |
| GET/PUT  | `/api/v1/admin/site-configuration`          | Authorized admin                      |
| GET/PUT  | `/api/v1/admin/site-legal-consent`          | Authorized admin                      |
| GET      | `/api/v1/public/site-configuration/:locale` | Public, projected                     |
| GET      | `/api/v1/public/branding/logo`              | Public, current authorized media only |
| GET      | `/api/v1/public/branding/favicon`           | Public, current authorized media only |

`site.configuration` and `site.legalConsent` are reserved private SystemSetting keys; use only their dedicated managed endpoints. Never store secrets in system settings. Public responses do not expose raw settings or storage keys. Public web branding uses same-origin `/api/public-branding/:kind`; it uses the default favicon if none is available. Configuration is request-scoped/no-store; refresh the page after admin changes. Optional analytics/marketing integrations are not installed by CORP-013.

## Verification

From repository root:

```sh
pnpm verify:corp-013
pnpm db:validate
pnpm db:migrate:diff
pnpm docs:check
pnpm verify
```

With local API (port 4000) and Public Web (port 3000) running, create both managed settings in Admin, and pause edits during the check:

```sh
SITE_REQUIRE_CONFIGURED=true pnpm site:verify:http
```

The HTTP/SSR smoke is read-only. Origins can be changed using `SITE_SMOKE_API_ORIGIN` and `SITE_SMOKE_WEB_ORIGIN` (HTTP loopback only). It checks EN/TR public JSON and rendered HTML, navigation, consent presence, policy identity, unauthenticated admin access, unsupported public routes, and branding API/proxy behavior. It does not run browser JavaScript. If no branding asset is selected, 404 is expected; selected images must be backed by valid WebP objects. Do not remove or replace existing configuration solely to run a test.

The dedicated Navigation & Site Runtime CI job runs the original navigation model/repository and configuration/consent database smoke tests, creates synthetic configured fixtures in its isolated database, builds and starts API and Next.js standalone, then exercises real HTTP responses. Do not run `site:fixture:ci` on your development database. The job is required by the existing quality gate.

## Acceptance record

Packages A–D: developer-reported automated tests and browser acceptance passed (B: 17/17, C: 17/17, D: 27/27). Cookie preferences were verified after creating the required legal configuration. Package E adds final automated integration and CI wiring. Record actual local and CI results before closing CORP-013; this document does not claim the final CI job has already passed.
