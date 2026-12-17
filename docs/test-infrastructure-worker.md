# CORP-017 B — Infrastructure integration and worker reliability

## Baseline (local V8 report, after Package A)

| Workspace |  Lines | Branches | Functions | Statements |
| --------- | -----: | -------: | --------: | ---------: |
| Contracts | 89.23% |   70.43% |    65.96% |     87.83% |
| API       | 43.08% |   35.92% |    32.40% |     41.49% |
| Worker    | 10.20% |   20.00% |    10.00% |     10.20% |
| Admin     | 59.06% |   59.49% |    54.19% |     57.51% |
| Web       | 28.22% |   18.96% |    30.65% |     27.11% |

Inventory: 202 test files, not executed test count. V8 coverage excludes the standalone runtime suites. The worker workspace owns the system worker; media, publication and email workers live in the API workspace. Coverage of the API publication execution policy is distinct from coverage of its persistence service.

## Fast suite

`pnpm verify:corp-017:b` builds contracts, generates the Prisma client and runs focused Vitest tests for publication attempt reservation, stale generations, retry classification and terminal failure reconciliation, plus the system worker suite. The mocked transactions test orchestration, not real locking or commit behavior. Worker unit tests verify wiring, processor dispatch, safe failure logging and connection cleanup. No external service or real record mutation is intended in this suite.

## Runtime suite

Run `CORP_017_RUNTIME_CONFIRMED=true pnpm test:runtime:corp-017:b` only against disposable, isolated local PostgreSQL, Redis, MinIO and Mailpit. Stop unrelated workers and API processes sharing this infrastructure before executing. Verify the environment and apply existing migrations first; do not reset a shared database. The confirmation is not a replacement for the existing smoke safety checks. The system-worker check requires localhost Redis port 6382, creates a random queue prefix, checks valid jobs, retained job-ID deduplication, unrecoverable failures and continued processing, and removes only its isolated queue. On timeout or cleanup failure, inspect the isolated Redis test instance; do not flush shared Redis. Existing runtime suites check media queue processing, storage round trips, distributed rate limiting/cache and publication recovery/email outbox. The dedicated system-worker runtime test does not exercise publication/media/email workers itself. No live mail service should be configured.

## Coverage and acceptance

Re-run API and worker coverage after the focused and runtime suites pass; regenerate the workspace inventory and coverage summary. Runtime smoke execution is separate from Vitest and must not be counted as V8 coverage. Do not set thresholds until final measurements. Full process startup/shutdown signal testing, comprehensive PostgreSQL concurrency, all failure paths and production capacity are not certified by this package. No application source, migration or dependency changes.
