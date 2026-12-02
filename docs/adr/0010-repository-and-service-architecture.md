# ADR-0010: Repository and Service Architecture

## Status

Accepted

## Context

The API requires maintainable and testable business logic
with clear boundaries between HTTP handling, domain logic
and database persistence.

Direct database access from controllers would increase
coupling and reduce testability.

## Decision

Use a layered Controller-Service-Repository architecture.

Define domain-specific repository interfaces and inject
repository implementations into services.

Avoid generic CRUD abstractions until common requirements
have been established across multiple domains.

## Responsibilities

### Controllers

Controllers manage HTTP requests, response serialization
and transport-level concerns.

### Services

Services manage domain validation, business rules,
dependency orchestration and DTO mapping.

Services must not depend directly on Express or Prisma.

### Repositories

Repositories manage database queries and persistence.

Repository implementations translate known persistence
errors into domain-specific errors.

Unexpected infrastructure errors propagate to the
central error handling layer.

### Mappers

Mappers explicitly select fields exposed through DTOs.

Database models must not be returned directly as public
API responses.

### Composition

Domain modules construct repositories and services.

Use constructor-based dependency injection.

## Transactions

Transaction boundaries are defined by business operations.

Repositories accept normal and transaction-scoped
database clients.

Use interactive transactions for operations requiring
multiple dependent database writes.

Keep transactions short and avoid external network
operations inside transaction callbacks.

## Validation

Use Zod for runtime domain validation.

Reject unknown input fields and prevent unrestricted
mass assignment.

Database constraints remain the final integrity guarantee.

## Testing

Test business logic with mocked repository interfaces.

Test persistence behavior using real PostgreSQL smoke
tests.

Use transaction rollback to avoid leaving test data.

## Initial Implementation

Use SystemSetting as the initial repository and service
implementation.

System settings remain internal until authorization and
public visibility policies have been implemented.

## Consequences

- Clear responsibility boundaries.
- Database-independent business logic tests.
- Explicit dependency management.
- Predictable persistence error translation.
- Additional interfaces and mapping code.

## Future Considerations

Introduce HTTP error translation, request validation,
pagination, authorization and concurrency policies
during subsequent implementation tasks.
