# Pagination Standards

## Overview

The API uses offset-based pagination with standardized
response metadata, bounded query parameters and explicit
sorting and filtering allowlists.

## Query Parameters

| Parameter | Default         | Allowed values     |
| --------- | --------------- | ------------------ |
| page      | 1               | 1-10000            |
| limit     | 20              | 1-100              |
| sortBy    | Domain-specific | Explicit allowlist |
| sortOrder | asc             | asc, desc          |

## Response Contract

Paginated responses contain a data array and a
meta.pagination object.

### Example Response

```json
{
  "success": true,
  "data": [],
  "meta": {
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 0,
      "totalPages": 0,
      "hasNextPage": false,
      "hasPreviousPage": false
    }
  }
}
```

## Pagination Metadata

| Field           | Description                        |
| --------------- | ---------------------------------- |
| page            | Requested page number              |
| limit           | Maximum number of records per page |
| total           | Total number of matching records   |
| totalPages      | Total number of available pages    |
| hasNextPage     | Whether a subsequent page exists   |
| hasPreviousPage | Whether a preceding page exists    |

## Pagination Behavior

The database offset is calculated as:

```typescript
const offset = (page - 1) * limit;
```

The total number of pages is calculated as:

```typescript
const totalPages = Math.ceil(total / limit);
```

Empty datasets return zero total pages.

Pages beyond the last page return an empty data array.

## Request Validation

- Use Zod schemas to validate body, query and route parameters.
- Store validated request values in response locals.
- Do not mutate Express request query properties.
- Reject unknown query parameters.
- Reject repeated pagination parameters.
- Reject unsupported sorting fields and directions.
- Return HTTP 400 with safe field-level validation details.
- Do not expose raw invalid input values.

## Sorting and Filtering

Each domain must define explicit sorting and filtering
allowlists.

Apply identical filters to both record retrieval and
total count queries.

Use deterministic secondary sorting to ensure stable
record ordering when primary sorting values are equal.

## System Settings

### Supported Sorting Fields

- key
- createdAt
- updatedAt

### Supported Filtering Fields

- group

### Supported Sorting Directions

- asc
- desc

System settings pagination is currently internal.

HTTP endpoints will be introduced after authentication
and authorization are implemented.

## Database Consistency

Concurrent count and record retrieval queries may observe
different database snapshots.

Use stronger transaction isolation when an operation
requires snapshot consistency.

## Security Considerations

- Enforce maximum page and record limits.
- Reject unrestricted database query parameters.
- Prevent mass assignment.
- Avoid exposing sensitive database information.

## Verification

Run the PostgreSQL pagination smoke test:

```bash
pnpm db:smoke:pagination
```

The smoke test verifies pagination, filtering, sorting,
metadata calculation and transaction rollback.

Expected result:

```text
[PAGINATION_SMOKE] 10/10 checks passed
```

## Future Considerations

Introduce cursor-based pagination for large datasets
and high-volume activity streams when required.

## Architecture Reference

ADR-0012: Request Validation and Pagination.
