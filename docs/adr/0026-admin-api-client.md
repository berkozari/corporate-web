# ADR-0026: Admin API Client

## Status

Accepted

## Context

The admin application requires a centralized and typed
transport layer for backend communication.

## Decision

- Use centralized Axios transport infrastructure.
- Use the same-origin /api/v1 base URL.
- Use Vite proxying during development and preview.
- Require equivalent reverse proxy routing in production.
- Enable browser credentials.
- Validate API responses using shared Zod contracts.
- Normalize HTTP, network, timeout and cancellation errors.
- Preserve backend request IDs.
- Never expose raw transport errors or credentials.
- Reject absolute and path-traversal endpoint values.
- Do not automatically retry requests.
- Support request cancellation through AbortSignal.
- Introduce authentication and refresh coordination separately.

## Testing

Use Vitest and injected Axios adapters for isolated
transport and response validation tests.

## Consequences

Feature services share transport infrastructure without
duplicating response validation or error handling.

Browser cookie policies and cross-tab authentication
coordination require subsequent integration tests.

The Vite proxy is not a production deployment solution.
