# ADR-0071: Revision storage and publishing workflow foundation

## Status

Accepted for CORP-009.1; runtime cutover deferred.

## Decision

- Page remains the existing content owner and public lookup authority in this migration. PageStatus is unchanged. PageRevision has an independent RevisionState and an integer sequence unique per page.
- A versioned JSONB snapshot contains source page title, slug, body and SEO, non-default locale translations, all ordered blocks with stable source block IDs and locale data, and current generic media-reference owner keys and asset UUIDs. It contains no storage URLs or binary objects. JSONB provides an atomic content boundary and avoids partially updated child snapshots. Relational revision, event, page and actor identities remain foreign-key backed.
- The database checks snapshot shape, identity, timestamps and allowed state transitions. Only a non-baseline DRAFT can edit its snapshot, without simultaneously changing state. PUBLISHED and imported baseline rows reject updates. Full contract validation, authorization, expected revision/version checks, readiness and due-time checks belong to future services. The database does not infer authorization from a state change.
- Backfill exactly one immutable baseline per existing page, including missing translations, disabled blocks, legacy publication timestamps and observed media-reference IDs. IMPORT_BASELINE is not a human approval or publication event. Existing pages and their source tables remain unchanged. Legacy writes can make these baselines stale; pages created after migration have no revision until the workflow cutover. Do not use imported snapshots as active drafts or live content.
- No active revision pointer or slug reservation is introduced yet. The later cutover must lock pages, capture current legacy content, allocate revision numbers safely, establish live/working pointers and validate live slug uniqueness. Legacy write paths must be replaced or explicitly coordinated before enabling new workflow APIs.
- Media reference IDs are historical observations only. No new generic references are created because legacy deletion cannot clean revision owners yet. Existing media deletion behavior remains unchanged. Before activation, implement revision-scoped pins, ordered asset locks and deletion/rollback validation. Imported media can become unavailable before cutover.
- Page deletion retains existing cascade behavior; revision/event history is not a permanent audit log in this transitional schema. Events validate from/to shape, but are not yet automatically emitted, append-only, or tied to the current state. Future service transitions must insert events in the same transaction, enforce actor permissions and prevent unintended history deletion. Unpublish, rollback, scheduling workers and outbox are not implemented here.

## Verification

Run `pnpm publishing:test:workflow`, `pnpm db:smoke:revision-models`, `pnpm db:validate`, `pnpm db:migrate:diff` after deploying locally, and the existing localization regression. The migration smoke creates a uniquely named disposable schema in the local database, replays pre-009 migrations, inserts fixtures, executes the actual new migration and tests its constraints and preservation behavior. It drops only its own schema in normal cleanup; the database user must have CREATE SCHEMA permission. The test does not modify application records. Stop legacy writers and back up real data before migration deployment; the backfill takes write-conflicting locks and is not a zero-downtime deployment.
