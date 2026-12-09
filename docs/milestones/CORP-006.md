# CORP-006 — CMS Pages

## Scope

| Task   | Deliverable                               | ADR           |
| ------ | ----------------------------------------- | ------------- |
| 006.1  | Page model and invariants                 | 0044          |
| 006.2  | Repository and service                    | 0045          |
| 006.3  | Admin CRUD and contracts                  | 0046          |
| 006.4  | Slug availability and reserved names      | 0047          |
| 006.5  | Publication and published-only lookup     | 0048          |
| 006.6  | SEO metadata and fallback                 | 0049          |
| 006.7  | Media references and picker fields        | 0050          |
| 006.8  | Admin list, filters and lifecycle actions | 0051          |
| 006.9  | Admin editor and staged persistence       | 0052          |
| 006.10 | Integration regression and CI             | This document |

## Verification

Use the local development infrastructure only. Stop normal API and worker processes before running fixture-based tests. Apply tracked migrations to the local development database first. Run `pnpm pages:test:smoke-env`, `pnpm pages:verify`, `pnpm verify:corp-006`, `pnpm verify`, `pnpm build`, `pnpm docs:check` and the existing milestone audits. CI runs the CMS regression after the media regression and the CMS static audit with the existing static validation checks. Actual results must be recorded from a successful run, not inferred from this document.

HTTP smoke entry points use a random process-local CSRF HMAC key, which is also the existing rate limit identity key. The actual Redis Lua limiter and limits are unchanged. Each child verifies that the application configuration used the injected key. No Redis flush, application environment file edit, or production configuration change is needed. Temporary rate limit keys expire normally. Tests share the local Redis server but have separate counter identities. This is not a substitute for an isolated production-like environment. The wrapper refuses non-local endpoints and production mode.

The database-only media smoke validates concurrent reference writes and deletion. The HTTP media smoke adds authentication, permission, request validation, response contract, publication guard and deletion cleanup coverage. Synthetic media records do not contain storage objects; keep workers stopped. Tests clean their own fixtures. Browser fixtures are not removed automatically; inspect and delete only disposable records through the admin UI (unpublish first where necessary).

## Boundaries

Admin CMS is ADMIN-only. Published content is read-only until unpublished. Public lookup is internal; public HTML rendering and SEO routing are deferred. Multi-step editor persistence is not a single transaction. Revision history, optimistic concurrency, localized URLs, dynamic blocks and scheduled publication remain future work. Page media uses generic reference keys and transactional application helpers, not a Page foreign key. Static audit checks structure only; it does not establish correctness or security.
