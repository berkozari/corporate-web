# ADR-0009: Migration and Seed Strategy

## Status

Accepted

## Context

The corporate website and headless CMS requires
reproducible database schema changes and predictable
initial application data.

Database changes must remain traceable across local
development, CI and production environments.

## Decision

Use Prisma Migrate to manage PostgreSQL schema changes.

Create migration files in development, review the
generated SQL and commit migrations to version control.

Apply existing migrations through migrate deploy in
CI and production environments.

## Migration Policy

- Maintain migration files in apps/api/prisma/migrations.
- Review generated SQL before applying migrations.
- Never modify already applied shared migrations.
- Create corrective migrations when changes are required.
- Avoid unmanaged schema changes through db push.
- Do not automatically reset persistent databases.
- Verify migration status and schema consistency.

## Seed Architecture

Maintain a central seed entry point and separate
domain-specific seed modules.

Execute seed operations explicitly.

Initial configuration records are inserted using
createMany with skipDuplicates.

Existing configuration values must not be overwritten
by repeated seed execution.

Seed records must not contain secrets or production
credentials.

## Testing Strategy

Maintain database-independent seed unit tests.

Use a separate database smoke command for real
PostgreSQL CRUD and constraint verification.

Use transactions and rollback to prevent test
records from remaining in the database.

Verify migration and seed operations within the
GitHub Actions runtime smoke job.

## Production Considerations

Production migrations must be reviewed before
deployment.

Production seed operations require an explicit
deployment decision.

Runtime application credentials and migration
credentials will be separated during later security
and deployment milestones.

## Consequences

- Reproducible schema changes.
- Traceable migration history.
- Repeatable initial configuration.
- Existing settings remain protected during seeding.
- Additional migration review requirements.
- Explicit database lifecycle management.
