# Database Architecture

## Technology

- PostgreSQL 17.
- Prisma ORM 7.
- PostgreSQL driver adapter.
- Native PostgreSQL UUID identifiers.
- Schema-driven migrations.

## Schema Location

    apps/api/prisma/schema.prisma

## Generated Client

    apps/api/src/generated/prisma

Generated client files are not committed to version
control.

## Current Schema Models

| Model         | Table           | Description                     |
| ------------- | --------------- | ------------------------------- |
| SystemSetting | system_settings | Structured system configuration |

## SystemSetting

System settings are identified by unique keys.

Values are stored as JSONB.

Settings are categorized through the SettingGroup enum.

Supported groups:

- GENERAL
- SEO
- CONTACT
- SYSTEM

Settings are private by default.

Sensitive credentials must remain outside the
system settings table.

## Schema Commands

    pnpm db:format
    pnpm db:validate
    pnpm db:generate
    pnpm db:smoke

## Migration Workflow

Create a migration:

    pnpm db:migrate:create --name migration_name

Review the generated SQL before applying it.

Apply pending migrations:

    pnpm db:migrate:deploy

Verify migration status:

    pnpm db:migrate:status

Verify schema consistency:

    pnpm db:migrate:diff

## Database Seeding

Execute the initial configuration seed:

    pnpm db:seed

Seed execution is explicit and repeatable.

Existing setting values are preserved.

## Database Verification

Verify database connectivity:

    pnpm db:smoke

Verify system settings persistence:

    pnpm db:smoke:settings

The settings verification uses transactions and
rollback to avoid leaving test records.

## Migration History

The initial migration creates the system_settings
table and its associated enum, constraints and
indexes.

## Architecture Decisions

- ADR-0007: Database Access Strategy.
- ADR-0008: Database Modeling Standards.
- ADR-0009: Migration and Seed Strategy.

## Architecture Decisions

- ADR-0007: Database Access Strategy.
- ADR-0008: Database Modeling Standards.
