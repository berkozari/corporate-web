# Analytics and audit retention

This is a manually invoked local maintenance tool. It does not enable a scheduler, public endpoint, admin delete action or production purge. Default periods are engineering proposals, not legal requirements: 90 elapsed UTC days for analytics events and 365 for audit logs. Confirm organizational policy, applicable obligations, legal holds, backup retention and deletion requirements before any production use. The same tool never removes contact submissions, job applications, publication events, uploaded documents, queue jobs or logs. Audit identifiers can be personal data. Revocation of analytics consent stops future collection; historical retention is independent. No visitor identifier is available to target a person’s analytics rows.

## Safety and operation

From the repository root, with the local PostgreSQL instance running:

```bash
pnpm analytics:retention
```

This is always a read-only dry-run unless all apply gates below are present. It reports separate UTC cutoffs, eligible, deleted and remaining counts, no row IDs or payloads. Rows exactly at the cutoff are retained. The default batch is 500 rows **per table** and the permitted range is 1–1000. One invocation processes at most one batch per table, oldest first, in one transaction. An advisory transaction lock prevents overlapping cooperating apply runs. Candidate selection and deletion both enforce the cutoff. Repeatable read and transaction timeouts can abort the run; recheck the dry-run after failure. No automatic retry or loop. A local hostname alone does not prove isolation; verify the instance and port are not tunneled to a shared database.

Only if deletion is intended, after reviewing the dry-run, backing up as appropriate and stopping local API/worker processes that could write these tables:

```bash
ANALYTICS_RETENTION_ENABLED=true ANALYTICS_RETENTION_DRY_RUN=false \
  pnpm analytics:retention --apply --offline-confirmed
```

Optional shell variables: `ANALYTICS_RETENTION_DAYS` (90), `AUDIT_RETENTION_DAYS` (365), `ANALYTICS_RETENTION_BATCH_SIZE` (500). Use identical periods for preview and apply. Defaults are disabled for apply, dry-run true. Both flags and both environment gates must match; production NODE_ENV, non-loopback host, unexpected port/database or connection-string options other than a single explicit schema=public parameter are refused. Offline confirmation is an operator assertion, not process detection. Dry-run does not reserve rows or freeze the cutoff for a later command. After apply, run dry-run again; stop when the intended eligible backlog is cleared. Deletion is irreversible outside restore. Database backups and replicas may retain data according to their own lifecycle. The SQL role is not a tamper-proof audit store. No production automation or legal-hold mechanism is implemented.

## Reporting implications

Analytics reports count retained event data only. Old days can appear as zero after purge; zero is not proof of zero traffic. Contact/application counts have their separate retention policy. Audit API remains read-only; maintenance is the sole new deletion path. No schema change or new dependency is required.

## Verification

`pnpm analytics:smoke:retention` creates UUID-scoped fixtures inside a rollback-only transaction, checks dry-run, strict cutoffs, oldest-first batch selection, repeated runs, retained boundary rows and rollback. It does not run the maintenance CLI or delete existing data. `pnpm verify:analytics-retention` runs policy tests; `pnpm verify:analytics-monitoring` runs A–E targeted suites. CI extends the existing isolated Navigation & Site Runtime job with the database smokes, read-only real monitoring dependency smoke (`pnpm monitoring:smoke:runtime`) and targeted suites; the existing Quality Gate already requires that job.
