# ADR-0012: Request Validation and Pagination

## Status

Accepted

## Context

Application domains require consistent request validation,
bounded database queries and predictable response contracts.

## Decision

Use Zod for request validation and shared contracts for
pagination metadata and field-level validation errors.

## Request Validation

- Validate request body, query and route parameters.
- Reject unknown fields using strict schemas.
- Store validated request data in response locals.
- Do not mutate Express request query properties.
- Return standardized HTTP 400 responses.
- Limit validation responses to fifty issues.
- Do not expose raw invalid input values.

## Pagination

- Use offset-based pagination.
- Default to page one and twenty records per page.
- Allow a maximum of one hundred records per page.
- Allow a maximum page number of ten thousand.
- Return total record count and navigation metadata.
- Return empty results for out-of-range pages.

## Sorting and Filtering

- Use domain-specific sorting allowlists.
- Apply deterministic secondary sorting.
- Apply identical filters to records and total counts.
- Reject unsupported sorting and filtering parameters.

## Consistency

Concurrent count and list queries may observe different
database snapshots.

Use stronger transaction isolation when snapshot consistency
is required.

## Security

Reject mass assignment and unrestricted database query parameters.

Keep system settings operations internal until authentication
and authorization are implemented.

## Verification

Use database-independent unit and integration tests.

Verify pagination, filtering, sorting and transaction rollback
against PostgreSQL.

## Future Considerations

Introduce cursor-based pagination for large datasets and
high-volume activity streams when required.
