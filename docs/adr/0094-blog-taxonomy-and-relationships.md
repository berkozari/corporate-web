# ADR 0094 — Blog taxonomy and relationships

Status: Accepted for implementation; runtime acceptance pending.

Categories and tags use EN base and strict TR translation tables. CRUD is administrator-only with independent rate-limit budgets. Lists search EN/TR names and slugs and use bounded pagination with stable tie-breakers. PATCH preserves omitted fields. In-use taxonomy deletion is blocked by a row lock, reference check and database FK.

GET relationships returns sorted IDs. PUT accepts expected and next complete sets (100 IDs per kind); canonical lowercase sets are compared under the blog post row lock. Stale sets return 409. Targets are validated using parameterized key-share locks in fixed category-then-tag order. Differential changes to both joins commit atomically; unchanged joins and no-op timestamps are preserved. Missing targets return 404. Empty sets detach all. Set comparison is not a monotonic version and cannot detect a change reverted to the same set. Out-of-band database writes do not participate in this locking protocol.

Post listing categoryId and tagId filters use AND semantics. No new migration or dependency; no public taxonomy or publishing yet. Tests: `pnpm blog:test:taxonomy` and `pnpm blog:smoke:taxonomy`.
