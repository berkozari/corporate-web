# CORP-009 — Content Publishing Workflow

## Status and scope

Implementation through CORP-009.10. Closure requires a successful local regression, browser acceptance and green pull request checks. No production release is implied by milestone closure.

| Task   | Delivered capability                                                        |
| ------ | --------------------------------------------------------------------------- |
| 009.1  | Revision state machine and additive database foundation                     |
| 009.2  | Private drafts, review, approval, optimistic version control and media pins |
| 009.3  | Atomic live projection and published history                                |
| 009.4  | Version- and locale-scoped, expiring, revocable preview grants              |
| 009.5  | Scheduled publication and BullMQ worker                                     |
| 009.6  | Transactional outbox, leases and dispatch reconciliation                    |
| 009.7  | Durable execution budget, failure classification and manual recovery        |
| 009.8  | Restore as draft, archive, history and audited unpublish                    |
| 009.9  | Admin workspace and query invalidation                                      |
| 009.10 | Regression orchestration, real HTTP E2E, CI and runbook                     |

## Local acceptance

Use the local development/test infrastructure, not production. Stop API, Web, Admin and all ordinary workers (including the publication dispatcher); otherwise a real dispatcher may claim smoke fixtures before the isolated test worker. Keep PostgreSQL and Redis running. Review migration status; apply only expected pending migrations after backing up important data. Do not reset the database or flush Redis. Run the following from the repository root:

```sh
pnpm db:migrate:status
pnpm publishing:test:regression
pnpm verify:corp-009
pnpm publishing:verify
pnpm localization:verify
pnpm verify
pnpm docs:check
git diff --check
```

The publishing runner performs 22 sequential stages, including 8 feature unit/component commands, cache verification, database model verification, 7 revision HTTP/queue smoke commands and one production Next.js HTTP E2E. It stops on the first nonzero exit or terminated child. The E2E binds an Express server to an ephemeral loopback port and starts Next.js on loopback port 3109; that port must be free. It creates its own page, user, session and named queue; it never flushes Redis. It builds Web before launching the test. If interrupted forcibly, review only the identified test fixtures before cleaning up. Ordinary publishing workers must remain stopped during the entire run.

The HTTP E2E is not a real browser automation suite. Browser acceptance (completed separately) covers Admin controls, EN/TR edits, token copy and entry, scheduling, stale versions and navigation guards. Re-run those checks if the relevant UI changes. Static checks prove inventory and CI wiring only, not runtime behavior or complete security.

## Publishing worker operations

Deploy migrations before starting the new API/worker versions. Build the monorepo and run `pnpm publishing:worker:start` as a dedicated supervised process from the root with the same database/Redis configuration as API. For local development use `pnpm publishing:worker`. It is independent from generic and media workers. Do not start a production worker from a local smoke command. Stop gracefully on deployment; confirm process exit and worker logs. Keep credentials in environment/secret management, restrict Redis access, and use TLS for production transport. Do not log preview token bodies, authorization headers or private snapshots.

Scheduled times are explicit offset ISO timestamps normalized to UTC. PostgreSQL is the source of truth; the outbox controls Redis dispatch. Delivery is at least once; deterministic job IDs, page locks, generation versions and attempt fencing protect the publication transaction. A dispatch failure does not spend execution budget. Permanent failures or exhausted execution retries block that generation. Monitor `GET /api/v1/admin/pages/:id/revisions/working/execution` and worker logs. For blocked jobs inspect the safe error code and source content. Fix the cause; use `retry-schedule` with current revision ID/version and a future timestamp to start a new generation. Source drift is not bypassable. Cancel/reopen/archive as appropriate and create a new draft if the source must change. Never blindly retry old BullMQ IDs or modify execution counters directly.

When Redis is unavailable, committed schedules remain in PostgreSQL; restore Redis and monitor reconciliation. When the worker is unavailable, schedules can be late; restart the supervised process and inspect pending/blocked records. Neither exact wall-clock publication nor exactly-once message delivery is promised.

## Known boundaries and security review

- ADMIN remains the existing permission policy; mandatory independent approver is not implemented.
- Legacy CMS publication remains available for pages not adopted into workflow; the workflow is not a global mandatory editorial gate. Legacy mutation and source drift protections must be considered when changing CMS behavior.
- Published/archived history and media pins are retained. Imported baseline media integrity is not guaranteed; baseline restore is disabled. Retention policy and global preview cleanup remain future work.
- Preview tokens are bearer secrets, version/locale scoped and short-lived; already delivered content cannot be recalled. Preview renderer uses image placeholders and inactive CTAs.
- Admin revision block editing uses structured JSON, not visual PageBuilder. Monitoring uses manual refresh. Public reads are dynamic/no-store, not distributed cache invalidation. Existing tabs do not update by themselves.
- The milestone does not include a full penetration test, chaos testing, automated browser suite, or production deployment validation.

## Closure checklist

Record local regression and browser results in the PR. Verify the actual diff, no secrets or generated local fixtures, OpenAPI agreement and formatting. Commit on `feature/publishing-workflow`, push, open a PR to `main`, and merge only after CI passes and review is complete. After merge update local main. Do not squash or delete history outside the repository's established policy.
