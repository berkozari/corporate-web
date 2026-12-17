# ADR 0101 — Blog and search runtime verification

Status: Accepted for milestone implementation; local and CI execution pending.

## Decision

Use the existing PostgreSQL expression indexes and ranked candidate function. Add a
fail-closed regression runner, an isolated SQL performance diagnostic and a required
CI runtime job. No migration, dependency or production application change is needed.

The performance diagnostic replays the migrations through ranked search API in a randomly
named schema on the approved local development database. It generates 1,500 CMS
pages with translated blocks and 1,500 synthetic blog revisions with both locale
projections. Only this schema is removed in cleanup. No existing content is edited.

Run VACUUM ANALYZE on fixture tables, inspect six individual indexed predicates with
EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON), and report the normal planner choice. A
second diagnostic with enable_seqscan off verifies each matching GIN index is usable;
this is not evidence that production queries always use those indexes. Restore the
setting before benchmarking the actual ranked SQL function. SQL function plans may
show only Function Scan; the individual predicate plans are separate evidence.

Measure 12 warm samples per locale and query scenario (selective, broad, empty).
Report p50, p95 (nearest rank), max, result count, and plan/buffer summary. The 15s
statement timeout and correctness checks are enforced; timings are observational,
not a production SLA. Synthetic snapshots intentionally omit application-level
validation fields and use placeholder hashes; the SQL-only benchmark is not an
HTTP or publication-security test. The existing HTTP and production Next.js E2E
scripts verify those boundaries with valid workflow-created fixtures.

## Consequences

The independent Blog & Search Runtime CI job runs all 26 stages and is required by
CI Quality Gate. Existing runtime and corporate jobs remain required. Local
regression needs running Docker infrastructure, migrated local DB, stopped app and
worker processes, and an available E2E port 3111. The runner does not deploy or reset
migrations. Use the same fixture size for repeated comparisons; real data shape,
concurrent load, network latency and production hardware remain unmeasured.

Known limitations: bounded candidate scan and related-content pool, no global taxonomy
directory, offset pagination may shift between requests, no fuzzy search/autocomplete,
no scheduled blog publication or revision restore, and no embedded rich-text media.
