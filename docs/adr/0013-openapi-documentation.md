# ADR-0013: OpenAPI Documentation

## Status

Accepted

## Context

The API requires accurate and maintainable documentation
for frontend developers and future integrations.

Documentation must remain synchronized with implemented
API behavior and shared response contracts.

## Decision

Use OpenAPI 3.1 as the API documentation standard.

Maintain the specification in TypeScript and generate a
version-controlled JSON representation.

Reuse shared Zod schemas where applicable.

Use Swagger UI for interactive development documentation
and Redocly CLI for specification validation.

## Documentation Endpoints

- /api-docs/
- /openapi.json

Documentation endpoints are enabled in development only.

## Security

- Disable documentation access in production.
- Serve Swagger UI assets locally.
- Disable external specification validation.
- Do not persist authorization information.
- Restrict interactive requests to GET operations.
- Scope documentation CSP settings to documentation routes.

## Quality Gates

- Validate OpenAPI structure.
- Detect generated specification drift.
- Test documented endpoints against actual API responses.
- Verify documentation access restrictions.
- Retain existing application and runtime regression tests.

## Scope

Document implemented API operations only.

Introduce authentication security schemes when authentication
and authorization are implemented.

## Consequences

- Predictable API documentation.
- Reusable response schemas.
- Machine-readable API contracts.
- Additional documentation dependencies.
- Explicit specification synchronization requirements.
