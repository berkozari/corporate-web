# ADR 0088 — Corporate content editorial batch

## Decision

All seven content modules expose `PATCH /api/v1/admin/<kind>/editorial-batch`, using existing module update permission, active bearer session, rate limit and private no-store policy. Each request contains 1–100 distinct UUIDs with complete expected and next editorial state (position, isVisible, isFeatured). No-op items, unknown fields and invalid positions are rejected. UUIDs are compared case-insensitively. Equal positions remain legal and lists use the existing position/ID ordering. No publication, content, translation, media or relationship fields can be updated by this operation.

The repository uses static SQL identifier fragments for the seven known tables, parameterized values, ordered row locks and one transaction. It checks every expected state before executing a set-based UPDATE. A missing record is 404; changed state is 409 EDITORIAL_STATE_CONFLICT. All changes commit or none do. Ordinary PATCH remains supported and is serialized by its existing row lock; it does not have optimistic concurrency protection. The expected-state check is scoped to the three editorial fields, not a general revision/version or ABA detector. Concurrent updates to other fields are not overwritten.

Admin lists provide a separate editorial settings view for records on the current page. Numeric positions are explicit rather than globally renumbered; filters and pagination are preserved on return. Bulk flag buttons apply to selected rows locally. Save submits only changed rows as one batch; failure preserves drafts and requires returning to a fresh list before retrying. Session scope checks, navigation blocker and beforeunload prevent accidental loss. Visibility/featured remain editorial settings, not public publication.

## Verification

Run `pnpm corporate:test:editorial`, `pnpm corporate:test:editorial-ui`, `pnpm corporate:smoke:editorial`, full admin build/tests, existing corporate and publishing regressions, and regenerated OpenAPI checks. Smoke uses unique fixtures on local infrastructure only. Manually verify all seven routes, filtered/page-scoped changes, stale conflict in two tabs, bulk flag actions, position ties, refresh and navigation safety. Global drag-and-drop ordering, cross-page transactions, mandatory unique positions and publishing are deliberately outside this step.
