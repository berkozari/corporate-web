# ADR-0008: Database Modeling Standards

## Status

Accepted

## Context

The corporate website and headless CMS requires
consistent database modeling standards across multiple
application domains.

Database naming, identifiers, timestamps, relationships
and indexes must remain predictable as the schema grows.

## Decision

Use PostgreSQL and Prisma with consistent schema-driven
database modeling standards.

Introduce domain models incrementally during their
respective implementation milestones.

## Naming Conventions

- Prisma models use PascalCase.
- Prisma fields use camelCase.
- PostgreSQL tables use plural snake_case names.
- PostgreSQL columns use snake_case names.
- Prisma mappings define database naming explicitly.
- Enum values use uppercase naming.
- Custom indexes use descriptive idx_ prefixes.
- Custom unique indexes use descriptive uq_ prefixes.

## Primary Keys

Use native PostgreSQL UUID columns.

Generate UUID values using gen_random_uuid() at the
database level.

Foreign key columns must use compatible database types.

## Timestamps

Use timestamptz(3) for application timestamps.

Use database defaults for creation timestamps.

Use Prisma updatedAt behavior for ORM-managed updates.

Direct SQL updates must manage update timestamps
explicitly unless database triggers are introduced.

Serialize API timestamps using ISO 8601 UTC values.

## Relationships

Define referential actions explicitly.

Prefer restrictive deletion behavior for independent
domain entities.

Use cascading deletion only when the child entity
has no independent lifecycle.

Use nullable foreign keys where historical records
must remain after related entity deletion.

## Indexing

Create indexes according to actual query requirements.

Avoid redundant indexes on primary keys and unique
columns.

Consider composite indexes for frequent filtering
and sorting operations.

Review index effectiveness as production query
patterns become available.

## Soft Deletion

Apply soft deletion selectively according to domain
requirements.

Do not introduce deletedAt fields to every model
automatically.

Evaluate uniqueness and restoration behavior for
each soft-deleted entity.

## Initial Model

Introduce SystemSetting as the initial application model.

Support structured configuration values through JSONB.

Use unique setting keys and grouped settings.

Public visibility is disabled by default.

Secrets and credentials must not be stored as system
settings.

Public visibility does not replace authorization or
explicit response filtering.

## Migration Strategy

Maintain all schema changes through reviewed migrations.

Avoid unmanaged schema modifications through db push
in shared and production environments.

Migration creation and seed infrastructure will be
introduced in database modeling.

## Consequences

- Consistent database naming and identifiers.
- Predictable timestamp behavior.
- Explicit relationship and deletion policies.
- Incremental schema development.
- Additional UUID index storage overhead.
- Domain-specific decisions for deletion and uniqueness.

## Future Considerations

Review indexing, query performance, audit requirements,
retention policies and database access permissions
as application domains are implemented.
