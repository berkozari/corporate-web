# OpenAPI Development Guide

## Specification

Source specification:

    apps/api/src/docs/openapi.spec.ts

Schema components:

    apps/api/src/docs/openapi.schemas.ts

Generated specification:

    apps/api/docs/openapi/openapi.json

## Development Documentation

Swagger UI:

    http://localhost:4000/api-docs/

Raw specification:

    http://localhost:4000/openapi.json

Documentation endpoints are disabled in production.

## Commands

Generate the specification:

    pnpm docs:generate

Validate the specification:

    pnpm docs:lint

Verify synchronization and specification validity:

    pnpm docs:check

## Endpoint Development Workflow

1. Implement the endpoint and domain logic.
2. Define and validate request and response contracts.
3. Document the endpoint in the OpenAPI specification.
4. Generate the JSON specification.
5. Validate the documentation.
6. Run application and integration tests.

Document only implemented API operations.

## Security

Swagger UI uses local assets and route-scoped CSP settings.

External validation and persistent authorization are disabled.

Authentication schemes will be documented during the
authentication implementation milestone.

## Architecture Reference

ADR-0013: OpenAPI Documentation.
