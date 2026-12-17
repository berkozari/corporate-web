# ADR-0075: Scheduled publication and background jobs

## Status

Accepted.

## Decision

- Use existing `SCHEDULED`, `scheduledAt`, `lockVersion` and publication event constraints; no new migration.
- Admin schedules an APPROVED revision with an explicit UTC timestamp or offset, between 1 second and 365 days ahead of the PostgreSQL clock. Schedule and cancel increment version and write an event in the same Page-locked transaction. Rescheduling requires cancellation followed by a new schedule. Cancel clears `scheduledAt` and returns to APPROVED.
- The database schedule is authoritative; API does not attempt a Redis write after commit. A dedicated API-side publishing worker scans batches of 50 scheduled revisions up to 24 hours ahead every 5 seconds and enqueues delayed jobs. A version-specific job ID deduplicates concurrent dispatch. Keyset pagination avoids repeatedly scanning only the first batch. Redis downtime or loss of queued jobs is reconciled while the worker is running; no delivery SLA is implied.
- Jobs contain only page ID, revision ID and expected version. Under the Page lock, stale, deleted, cancelled, rescheduled or published revisions are harmless no-ops. Database time is checked again; no early publication. The SCHEDULE event's actor is the publication actor, not a job-provided identity. A missing, inactive or non-ADMIN actor blocks execution. Lock the actor row while publishing.
- Immediate and scheduled publication share the existing projection, source digest, media locks, readiness and transaction. Scheduled publication clears `scheduledAt`, records `publishedAt`, increments the version and records EXECUTE_SCHEDULE. Cancel versus execute is serialized. No draft is exposed before commit.
- BullMQ attempts are bounded; failed jobs remain in Redis for diagnosis, and their revision stays scheduled. Cancel and schedule again after correcting the underlying cause. Durable outbox, database-backed attempts and richer failure recovery/retention are reserved for transactional outbox and publication execution recovery. Failed jobs are not automatically replayed indefinitely. Old cancelled delayed jobs are harmless and can remain until processed. A lost Redis failed-job record can cause a new attempt on reconciliation; correctness still depends on the database guard.
- Run the worker with `pnpm publishing:worker` separately from the existing generic and media workers. Production process supervision, synchronized clocks, Redis persistence, queue monitoring and access restrictions are required. Do not run the real worker concurrently with fixture-based smokes. Queue contents and logs must not contain private snapshots or tokens.

## Verification

Run `pnpm publishing:test:schedule` and `pnpm pages:smoke:revision-schedule` with local PostgreSQL and Redis. The smoke uses a random queue name and only dispatches its own fixture pages. Regenerate and check OpenAPI. Run previous publication, preview and localization regressions and the monorepo quality gate. Record actual results; these checks do not prove production delivery guarantees.
