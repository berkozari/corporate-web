# CORP-016.5–016.6 — Database and distributed cache performance

## Source audit and scope

Analytics ingestion formerly resolved the full public site (site configuration, legal policy, navigation, menu pages, logo and favicon). It only consumes legal policy. Resolve legal settings and published legal pages in a dedicated repeatable-read transaction instead. Both paths reuse the same page projection and policy identity, with no persistent consent cache. Legal page publication, unpublication, translations and policy version changes are still checked against the database. Tests compare full and narrow projections inside rollback-only fixtures. Analytics still validates event content separately; this change does not make collection atomic with publication or consent updates.

Analytics reporting used an optional OR predicate on locale. Generate a parameterized equality predicate only when a locale is requested; no string-built SQL, and the same UTC range, grouping and limits are preserved. PostgreSQL may already simplify the old query; no performance gain is claimed before measurement.

Existing indexes cover time, event kind/time, category/content/time, audit time/actor and permissions, and search vector indexes from CORP-011. Do not add or remove indexes without representative EXPLAIN evidence. Contact and job application counts already have created-time indexes; locale-specific index candidates should be evaluated on representative volume. The source review does not establish the absence of N+1 queries throughout the project. Existing public page repository batches blocks and translations; the full site resolver batches referenced pages. Other route-specific query counts and broader load testing remain open.

## Read-only query plans

Run `pnpm analytics:inspect:plans` on the supported local database. It compares result parity and EXPLAIN ANALYZE BUFFERS for legacy/current SQL, for all locales and EN/TR, for the last 30 UTC calendar days. The transaction is read-only with a bounded statement timeout. It prints only row counts, timings, buffer counters and index names, not data or connection strings. Empty or small datasets and warm caches can make results inconclusive; sequential scans are not automatically defects. Compare on representative isolated fixtures before deciding on a migration. Existing `pnpm search:benchmark` is a separate synthetic search benchmark; run only with its documented isolated local safeguards.

## Distributed cache

Cache only the four operational queue observations (counts and discovered worker connections). These are already short-lived estimates, not authorization or business records. Redis key is versioned and scoped to queue definitions on the configured Redis database. Five-second TTL, six-second token-owned lease, atomic compare-and-publish and compare-and-release Lua scripts, strict schema and expected queue order, no partial snapshots cached. Cooperating readers wait at most ten 100 ms intervals plus bounded Redis command time before returning unavailable values; they do not start another queue scan on normal contention. Cache outages fall back to existing bounded local probes. A timed-out Redis command may have succeeded; lease TTL bounds that case. No permanent keys, wildcard deletes, retry or job mutations. Redis is a trusted internal dependency. No per-user or arbitrary request keys are introduced.

Existing 10-second process-local snapshot cache remains. Queue observations may therefore be up to about 15 seconds old plus probe latency; refresh after this interval for worker tests. Process metrics, database readiness, and retained failure counts are NOT shared in Redis. Queue cache invalidation is TTL-based; there is no event-driven invalidation. Failed probes are returned without publishing a cache entry. This is an operational optimization, not a full distributed monitoring system. Redis failover, process crash and lease expiry can lead to duplicated live probes; correctness does not depend on exactly-once execution.

## Publication and consent safety

Do not cache public CMS/blog/career bodies, preview tokens, public media authorization, legal state, JWT/session/RBAC results or raw audit/analytics data across requests in this package. Existing public no-store behavior and React per-render memoization are retained. A future publication cache needs a reliable revision/version fence covering publish, unpublish, rollback, translation and media changes, including invalidation races and Redis outages. TTL alone cannot enforce immediate revocation. This deliberately leaves cross-request public content caching deferred, rather than weakening existing publication guarantees.

## Validation

Run `pnpm verify:corp-016:c`, `pnpm analytics:smoke:report`, `SITE_PUBLIC_INTEGRATION_CONFIRMED=true pnpm site-public:smoke:repository` on isolated local fixtures, `pnpm monitoring:smoke:cache`, `pnpm monitoring:smoke:runtime` and the query-plan inspection. The Redis smoke uses two clients and unique synthetic keys with TTL/explicit cleanup. No schema migration or dependency added. Production-like latency, cache hit ratio and full load tests remain for Paket E. Installer validation is not a runtime or semantic TypeScript test.
