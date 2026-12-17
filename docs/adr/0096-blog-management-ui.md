# ADR 0096 — Blog management UI

## Decision

Add four guarded ADMIN-only routes for posts, authors, categories and tags. Use the existing authenticated request boundary, session-scoped TanStack Query keys, shared Zod contracts, and MediaPicker. Lists are server-paginated; relation choices use searchable, paginated lists rather than loading all records.

English/shared fields, Turkish translations, media, and taxonomy relationships have independent save actions. PATCH includes changed fields only. Relationship replacement sends both expected and next sets. A synchronous lock prevents duplicate writes; unknown write outcomes require leaving and reopening before retry. Navigation blockers and beforeunload protect unsaved and invalid rich text. Tiptap sessions are remounted after confirmed save/reset. The admin editor does not publish anything.

## Limits

Author user linkage accepts an optional existing user UUID; no account enumeration endpoint is introduced. Existing selected relationship labels can be resolved on demand to avoid request bursts; selected IDs are retained across pages. English and translation writes do not yet use a revision version; optimistic publishing concurrency belongs to blog publication. There is no public route or publishing action. UI integration tests mock API and editor boundaries; the real Tiptap tests remain in rich text policy. Browser acceptance and HTTP regression are required before closure.
