# ADR-0045: Page repository and service

## Status

Accepted

## Decision

- PageService takes a PageRepository dependency; the Prisma implementation is injected by callers. Service unit tests use mocks without a database connection.
- Strict inputs allow title, canonical slug and plain text body only. The actor ID is a separate trusted server argument; future controllers must obtain it from authenticated context. Status, SEO fields, IDs and timestamps are not writable through these inputs. Authorization is not implemented in this internal layer.
- Create explicitly defaults to DRAFT and records both actor IDs. Update and delete use a DRAFT predicate in the write itself; published records cannot be changed through these operations. A zero-row write is classified by a follow-up lookup (classification can race, but the write remains guarded).
- The unique database index is authoritative; P2002 on page creation/update is mapped to PAGE_SLUG_CONFLICT. Other unexpected failures propagate to the existing safe error boundary. No blind automatic write retries.
- List supports literal case-insensitive title/slug search, optional status and bounded pagination. Count and rows share a RepeatableRead snapshot; ID is the deterministic tie-breaker. List omits body. Separate page requests can still see concurrent edits.
- This task allows hard deletion only of drafts, before page/media references exist. page media reference integration must integrate reference detachment into the same transaction before page deletion is exposed with references. Concurrent edits remain last-write-wins; optimistic version checks and revisions are deferred.
- getBySlug is an internal lookup that may return drafts. Never expose it directly to a public route. Publishing, route reservations, SEO, permissions and HTTP contracts are deferred to subsequent tasks. Plain text must be escaped when rendered.

## Verification

Run the page service unit tests and `pnpm db:smoke:page-repository`. The latter deploys all migrations to a randomly named isolated local PostgreSQL database and drops only that database. It verifies the real Prisma adapter, conflict handling, guarded writes and pagination. No migration or dependency changes are needed.
