# Production operations and recovery

## Scope and safety

The local recovery drill uses the production migration image and a PostgreSQL 17 image, not a development or production database. Both temporary PostgreSQL containers have no published ports, no host mounts, network `none` and a temporary data filesystem. The migration container shares only the source container's isolated network namespace so it can connect via loopback. The drill compares all committed migration directory names, checks required schema tables, restores a synthetic row from a custom-format dump, checks SHA-256 and removes its containers and temporary backup. It may pull the fixture PostgreSQL image if missing. Do not run on a remote Docker context. On interrupted cleanup, inspect `docker ps -a --filter name=database-recovery-` and remove only containers from the interrupted drill; never prune unrelated containers or volumes.

```sh
pnpm verify:database-recovery
DATABASE_RECOVERY_CONFIRMED=true pnpm production:recovery:check
```

The migration image must already exist from `pnpm production:artifacts:build` (or `pnpm production:build:check`) and match the current source. No seed, production credentials, development Compose or actual production TLS endpoints are used. CI runs the same drill after production image metadata verification. The isolated database fixture is not a full production stack startup or application-level restore acceptance test.

## Live backup (only on a provisioned production host)

Use a dedicated restricted deployment account. The existing `.env.production` must be validated and owner-only; the live project is fixed to `corporate-web-production`. Run outside schema migrations, and coordinate with operators. The existing database container must be running. These operations do not start the production stack or reset a database.

```sh
PRODUCTION_OPERATION_CONFIRMED=true pnpm production:backup
# Use the actual directory name printed by the backup command:
pnpm production:backup:verify -- production-REPLACE_ME
DATABASE_RECOVERY_CONFIRMED=true pnpm production:backup:restore-check -- production-REPLACE_ME
```

The backup command writes `backups/production-<random>/database.dump` and `manifest.json` with private modes (directory 0700, files 0600). If `backups/` already exists, inspect its contents and ensure it has owner-only permissions before using the command. The directory and dumps are already Git-ignored and excluded from the Docker context. The archive uses `pg_dump --format=custom --no-owner --no-privileges`; it records size, SHA-256, exact local PostgreSQL image ID and successfully applied migrations. Restore checks require the trusted matching local PostgreSQL image (retain the image or a trusted export), and use `pg_restore --exit-on-error --no-owner --no-privileges` into a new isolated container, never the live database. Only restore trusted backups: checksums are not signatures. Backup/restore checks compare the migration inventory and required tables, not every row or the complete business state. Backups may contain personal data, session data and confidential application records; do not upload dumps or manifests to public release artifacts. Encrypt and copy backups off-host to controlled storage, establish retention and access policies, and test recovery on a separate machine. This script is an on-demand operation, not an installed scheduler. Configure scheduling and monitor its exit status on the target host. A PostgreSQL logical dump does not include cluster-wide roles, Redis queues, S3 objects, SMTP or TLS secrets; plan their separate protection/reconciliation. Recovery point and recovery time objectives have not been measured against real data.

## Deployment checklist

1. Provision target host, DNS, TLS certificates for both hosts, private HTTPS S3 bucket and admin-origin CORS; confirm storage credentials, database and Redis volume ownership, and external access to proxy only. Check the fixed edge subnet for collisions. Email and public submissions remain disabled until deliberately configured.
2. Use an immutable reviewed source revision. Record image IDs/platform from the image artifact manifest, retain the previous images, configuration and a verified off-host backup; ensure enough storage. Do not replace the live stack with fixture buildcheck tags. The image artifact manifest describes local image IDs, not published registry digests.
3. Validate production config and build actual target images with `pnpm production:compose config` and `pnpm production:compose build`. For an existing deployment take a fresh backup before changing schema. Review migrations for backwards compatibility, lock duration and destructive changes. Stop writes/workers in a planned maintenance window when necessary; first deployments have no existing database backup.
4. With explicit production authorization, run `PRODUCTION_OPERATION_CONFIRMED=true pnpm production:compose migrate`. Use the existing explicit seed/bootstrap operations only after reviewing their behavior; never seed an existing database blindly. The existing `up` command checks Prisma migration status and waits for health. Start only after TLS and environment are ready: `PRODUCTION_OPERATION_CONFIRMED=true pnpm production:compose up`.
5. Run `PRODUCTION_OPERATION_CONFIRMED=true pnpm production:health:check`. It verifies all nine expected containers are running, the five existing Compose health checks are healthy, both HTTP-to-HTTPS redirects, `/en`, `/tr`, admin login, public API denial and the admin API readiness response with HSTS. TLS certificate verification stays enabled. It does not prove the three workers consume jobs, and it does not test write paths, S3 uploads, authenticated workflows, email delivery or full external availability. Run controlled application acceptance and worker tests before exposing the release.

## Rollback decision and runbook

- Stop promotion and diagnose the failed readiness/acceptance step. If continued traffic is unsafe, put the service into an approved maintenance window and stop writers/workers. Use graceful shutdown and record the release, migration history and observed failure. Avoid `down -v`, `prisma migrate reset`, or destructive SQL.
- If schema is compatible with the previous release, restore the previously retained, verified image set and matching configuration on the target host, using the previous source revision/Compose service definitions and exact verified image IDs (not an unverified `latest` tag). Confirm all service tags before starting without rebuild; run readiness and application acceptance again. Reconcile queued jobs and storage changes with the rollback plan.
- If schema is incompatible, application-only rollback is unsafe. Prefer a reviewed forward repair; if recovery is needed, coordinate outage and data loss approval, restore the verified backup into a separate recovery database, validate data and external storage consistency and then perform a controlled cutover. Never overwrite production automatically. Recover roles and S3/Redis state separately. Record actual recovery point, elapsed time and any data loss.

This runbook deliberately does not automate live rollback, destructive restoration, registry publishing, certificate renewal or production cutover. These require a provisioned target and an operator-approved plan. Fixture recovery and offline validation are the local acceptance gates; live health and rollback acceptance remain deployment-time gates.
