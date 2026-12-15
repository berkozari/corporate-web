# CORP-011 — Blog & Content Discovery

## Scope

1. Blog post, author, category, tag and bilingual taxonomy models.
2. Blog post and author management API.
3. Category, tag and atomic relationship API.
4. Tiptap editor, strict JSON document policy and safe renderer.
5. Four Admin management screens.
6. Immutable bilingual revisions, review, approval, publication and unpublish.
7. PostgreSQL EN/TR full-text search with six GIN expression indexes.
8. Ranked search, filters, bounded validated pagination and public search API.
9. Public blog listing/detail, related articles, SEO, localized routes and private media delivery.
10. SQL performance diagnostics, regression runner, CI integration and documentation.

## Architecture and boundaries

Editorial data is mutable; published content is resolved from immutable snapshots and
matching EN/TR projections. Search uses only validated public content. Private object
storage remains private, and public media delivery is scoped to live content. Admin
publication remains ADMIN-only; saving a draft does not publish. See ADRs 0092–0101.

Public routes: `/{locale}/blog`, `/{locale}/blog/{slug}`, `/{locale}/search/results`.
Public REST routes: `/api/v1/public/blog`, `/api/v1/public/blog/:locale/:slug`,
`/api/v1/public/blog/:locale/:slug/media/:mediaId`, `/api/v1/public/search`.

## Verification

From the repository root, with Node/pnpm dependencies installed, Docker services
running and the local database migrated (22 migrations as of this milestone), stop
API, Admin, Web and workers before running:

```sh
pnpm blog:test:regression
pnpm verify:corp-011
pnpm blog:verify
```

Expected: runner unit tests 4/4, static inventory 7/7, SQL performance 4/4,
public blog production E2E 7/7 and regression runner 26/26. The runner includes
storage initialization, contract/UI tests, schema replay, document audit, publication
and search smoke tests, performance diagnostics and production HTTP E2E on port 3111.
See ADR 0101 for interpretation of the performance output.

Final cross-milestone checks:

```sh
pnpm corporate:verify
pnpm publishing:verify
pnpm localization:verify
pnpm verify
pnpm docs:check
git diff --check
```

CI requires Static Validation, Application Tests, Production Build, Runtime Smoke,
Corporate Content Runtime and Blog & Search Runtime before CI Quality Gate succeeds.

## Closure

Local final regression and CI status must be confirmed before merge. The performance
benchmark is a reproducible local SQL baseline, not production capacity certification.
Do not commit fixture data, logs, secrets or installer backups. No new migration is
introduced by task 011.10. Remaining product and operational boundaries are recorded
in ADRs 0092–0101.
