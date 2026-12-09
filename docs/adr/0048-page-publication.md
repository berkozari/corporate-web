# ADR-0048: Page publication and visibility

## Status

Accepted

## Decision

- ADMIN-only `pages:publish` controls both explicit publication operations. Existing CRUD and read/write rate limiting remain unchanged.
- A conditional database update matches the expected status and sets `publishedAt` and `updatedById` together. Duplicate transitions return 409; missing rows return 404. Existing reserved slugs may be unpublished but not published.
- A published lookup filters by status and non-null publication timestamp in PostgreSQL, excludes reserved slugs, and returns only public content fields. It is internal until public routing is designed. No anonymous HTTP route is introduced.
- Unpublishing clears `publishedAt`; republishing sets a new server timestamp. No scheduling, revision history, optimistic edit versioning or cache invalidation is introduced. Existing in-flight reads may return their prior snapshot.
- Publishing does not make a page publicly reachable yet. Body remains plain text and must be escaped by the eventual renderer. Media reference integrity and separate draft revisions are future work.
