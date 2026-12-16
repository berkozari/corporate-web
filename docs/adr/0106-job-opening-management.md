# ADR 0106 — Job opening management and publication

## Decision

Use the existing JobOpening and JobOpeningTranslation models. English is authoritative for shared fields; Turkish has independent localized plain-text content and slug. ADMIN-only management uses five permissions and independent Redis read/write budgets. Public reads have a separate IP budget. All reads use no-store. No applicant data is included in job responses.

Draft creation accepts no server-owned fields. Full replacement of English/shared fields, Turkish translation upsert/removal, lifecycle changes and deletion require expectedVersion. Only DRAFT permits editing; parent CAS in a ReadCommitted transaction serializes translation and parent edits. Unique conflicts roll back. DRAFT → PUBLISHED or ARCHIVED; PUBLISHED → CLOSED; CLOSED → DRAFT or ARCHIVED; ARCHIVED is terminal. Publication requires complete bilingual content and a strictly future deadline if supplied. Closing clears publishedAt in accordance with the database constraint. Reopening returns to DRAFT and requires explicit republishing. Only drafts without applications may be deleted; FK restriction is the final guard. No revision history or separate job audit table exists.

Public listing and detail read only PUBLISHED jobs with publishedAt at or before request time and deadline absent or strictly in the future. Both locales must exist and have nonempty summary and description; selected records are additionally validated for complete safe text. An inconsistent matching record fails the listing closed (503) rather than returning unvalidated content or misleading pagination; detail returns 404 for incomplete content. Public count and page share a RepeatableRead snapshot, sorted publishedAt DESC/id ASC. The admin list omits description; public lists omit description and internal metadata. Public detail includes localized alternateSlug, no fallback. English/TR slugs are independently unique. Deadlines are UTC instants, not end-of-day dates.

## Consequences and limits

Expiration removes the public job without automatically updating the stored status. Staff must close expired jobs explicitly; the future application service must recheck status/deadline and locale under transactional coordination at submission time. No public application, email, or UI is introduced here. No revision snapshots, job event log, scheduled publishing or historical slug redirects. Direct SQL writes bypass service policy; operational access must be restricted. Rate budgets and proxy configuration need production tuning. No new migration/dependency. DELETE uses a JSON expectedVersion body; client/proxy must preserve it.

## Verification

`pnpm career:test:jobs`, `pnpm career:smoke:jobs`, `pnpm docs:generate`, `pnpm docs:check`, `pnpm verify`. Smoke uses isolated test identities and local database/Redis only, with cleanup by fixture IDs.
