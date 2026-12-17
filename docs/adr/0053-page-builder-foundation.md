# ADR-0053: Dynamic page builder foundation

## Status

Accepted

## Decision

- A Page owns zero or more PageBlock rows. Existing Page.body, SEO, publication status and media references are unchanged; no content backfill is performed. PageBlock has a stable UUID, type, position, schemaVersion, object-valued JSONB data, enabled flag and timestamps.
- Nine initial block types are listed in the database enum. Multiple blocks of the same type are allowed. Per-type strict schemas, defaults and supported schema versions are introduced in the shared block registry; a structurally valid JSON object is not necessarily renderable content.
- The database requires a unique (page_id, position), nonnegative integer position, positive smallint schema version and JSON object data with at most 65,536 bytes in PostgreSQL's JSONB textual representation. The unique index also covers ordered page lookups. Gaps are allowed at storage level. Future services must enforce contiguous zero-based final order and at most 100 blocks per page, and use a page-row lock and collision-free temporary positions within the integer range when reordering. No count trigger is added.
- Block mutations must lock the parent Page row, require DRAFT, update page provenance and commit all affected rows atomically. No block mutation API exists in this task; database constraints alone do not enforce the parent publication status. Publishing, deletion and ordering must share the parent lock protocol.
- Page deletion cascades to its blocks. Before adding media-bearing blocks, integrate existing MediaReference helpers in block update/delete and page deletion transactions, using stable block UUID owner keys. Cascade does not remove generic MediaReference records. Never persist presigned URLs. No block media references are written yet.
- isEnabled controls future rendering, not authorization. Public reads must require a published parent page and enabled blocks, validate supported type/version and render safe structured content rather than executable HTML. Existing public lookup behavior remains unchanged. A future rendering policy will preserve legacy body content.
- Revision snapshots, locale-specific content, nested blocks and drag-and-drop are outside this task. No extra dependencies, HTTP endpoints, seeds or existing migration edits are required.

## Verification

`pnpm db:smoke:page-block-models` deploys the complete migration chain in a randomly named isolated local PostgreSQL database, verifies relational and structural constraints and removes only that database. The domain unit tests cover type, position, version and draft policy. Database validation does not replace future registry, authorization, media or rendering tests.
