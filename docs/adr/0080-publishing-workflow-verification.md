# ADR 0080 — Publishing workflow verification and CI

## Decision

Keep infrastructure-independent checks in the existing static validation job. Append publishing runtime verification to the existing localization runtime job, after its infrastructure setup and migrations. The central regression runner is sequential and fails closed at the first failure. It never deploys migrations, resets databases or flushes Redis. Local smoke tests require ordinary worker processes to be stopped.

Use a production Next.js HTTP E2E in addition to existing API, queue, component and manual browser tests. Bind Express to loopback with an ephemeral port; launch Next on loopback port 3109 with a runtime CMS origin pointing at that Express server. Use the existing isolated smoke runner and unique database fixtures, plus a dedicated BullMQ queue with page-scoped outbox dispatch. Stop child processes and close the queue before deleting owned fixtures. Assert exact locale rendering, draft isolation, optimistic version conflict, preview token invalidation, immediate publication, scheduled execution, restore, archive and unpublish. No new browser automation dependency is introduced.

## Consequences

The CI runtime job takes longer and requires the existing local PostgreSQL and Redis services and Next build environment. Static verification checks declared scripts, migration inventory, source entrypoints and CI wiring, not security or correctness. HTTP E2E is not browser E2E; retain the separately recorded Admin browser acceptance results. If the existing CI job topology changes, review the insertion points rather than silently creating an unconfigured runtime job. The test requires a free port and can leave fixtures after a forced process kill; no broad deletion is permitted.
