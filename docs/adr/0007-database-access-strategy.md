# ADR-0007: Database Access Strategy

## Status

Accepted

## Context

The corporate website and headless CMS platform
requires a relational database and a maintainable
type-safe data access layer.

Database connections must be managed consistently
across development, testing and production environments.

## Decision

Use PostgreSQL with Prisma ORM 7.

Use the PostgreSQL driver adapter through
@prisma/adapter-pg and the native pg driver.

Maintain the Prisma schema within apps/api/prisma.

Generate Prisma Client into apps/api/src/generated/prisma.

Do not commit generated client files to version control.

## Connection Management

- Maintain one Prisma Client instance per API process.
- Configure the connection pool through environment
  variables.
- Use a maximum initial pool size of ten connections.
- Configure connection, idle and statement timeouts.
- Establish database connectivity before starting
  the HTTP server.
- Close database connections during graceful shutdown.

## Application Architecture

Controllers must not access Prisma Client directly.

Repository modules are responsible for database
operations.

Service modules are responsible for business rules
and transaction orchestration.

Database connection configuration must not be logged
with credentials.

## Testing Strategy

Maintain database-independent unit and HTTP tests.

Use a separate database smoke command to verify
real PostgreSQL connectivity, query execution,
transactions and connection lifecycle.

Run database smoke validation during the
GitHub Actions runtime smoke job.

## Alternatives Considered

### Direct PostgreSQL Driver

Provides maximum query-level control but requires
additional work for type safety and schema management.

### Alternative ORM

Other ORM solutions may provide similar capabilities,
but Prisma is selected for its schema-driven
development and migration workflow.

## Consequences

- Centralized database connection management.
- Type-safe database operations.
- Reproducible generated clients.
- Explicit database lifecycle.
- Additional ORM and client generation dependencies.
- Database availability becomes a startup requirement.

## Future Considerations

Application data models, migration policies, seed
infrastructure, repository implementations,
database readiness and query optimization will
be introduced in subsequent tasks.
