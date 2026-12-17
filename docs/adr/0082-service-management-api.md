# ADR 0082 — Service management API

Status: Accepted for implementation

## Context

Corporate content foundation introduced Service and ServiceTranslation. English is authoritative in Service; Turkish is a separate row. These are editorial records, not published snapshots.

## Decision

- Mount `/api/v1/admin/services` with list/create, detail/PATCH/delete, translations list, `GET/PUT/DELETE /:id/translations/tr`, and `GET/PATCH /:id/media`. Translation PUT creates or fully replaces Turkish content; its body includes `locale: "tr"`. PATCH does not reset omitted fields. Cover media PATCH requires `coverMediaId` (UUID v4 or null).
- Add explicit `services:read`, `services:create`, `services:update`, `services:delete` permissions for ADMIN only. Translation and media changes use update. Use current bearer-session validation, request validation, no-store headers, standard error/response envelopes and independent Redis read/write rate limits.
- List is paginated (default 20, max 100), title/slug search in EN and TR, literal wildcard escaping, editorial visibility/featured filters and deterministic sort with ID tie-breaker. List omits body. Count and items use a RepeatableRead transaction.
- Parent row locks serialize service updates, translation/media mutations and deletion. Locale-scoped unique indexes arbitrate slug conflicts (409 SERVICE_SLUG_CONFLICT). Writes remain last-write-wins; no optimistic version field is introduced. Translation replacement is idempotent in content, not timestamp.
- Media owner key `corporate:service:<canonical-uuid>:cover` uses existing MediaReference and attach/detach helpers. Require READY IMAGE, lock service then media assets in ascending UUID order; verify new asset before detaching old one. Delete service and detach cover in one transaction; translation cascade removes translations. Generic media references are application-managed, not foreign keys to Service. Do not bypass repository deletion with direct SQL/Prisma writes in application code.
- No public route, publication, or PageRevision integration in this step. `isVisible` and `isFeatured` are editorial preferences only. Later integration must preserve published snapshots, handle referenced service deletion, and pin published media independently. This is not a publishing or audit-history mechanism.
- Existing schema and dependencies remain unchanged. API spec is regenerated from source after install. Full milestone CI integration is planned for corporate regression checks.

## Verification

Run `pnpm corporate:test:services`, `pnpm corporate:smoke:services`, `pnpm docs:generate`, `pnpm docs:check`, and existing monorepo/publishing regression. Stop API and all workers before smoke tests; run only with local PostgreSQL and Redis. Fixtures use random IDs and isolated rate-limit credentials. No Redis flush or database reset. READY image fixtures are DB metadata only, not uploaded objects. No browser or production verification is claimed here.
