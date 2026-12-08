# ADR-0027: Admin Query Management

## Status

Accepted

## Context

The administration application requires consistent server state,
cache management, retry policies, and session isolation.

## Decision

- Use TanStack Query for remote server state.
- Keep a single application QueryClient instance.
- Provide a factory for isolated test clients.
- Use centralized query key definitions.
- Separate public and session-scoped cache keys.
- Use a default stale time of 30 seconds.
- Collect inactive query data after five minutes.
- Retry transient read failures at most twice.
- Do not retry authentication or authorization failures.
- Do not automatically retry mutations.
- Do not queue mutations solely because the browser is offline.
- Forward query cancellation signals to the API client.
- Do not persist private query data in browser storage.
- Keep application health checks independent from authentication.

## Session Isolation

Before switching authentication identities, disable protected
queries, cancel pending queries and clear private cached data.

In-flight mutations require separate lifecycle protection.

The authentication integration will implement these transitions.

## Consequences

Server state is managed consistently without duplicating
cache and retry logic across components.

API connectivity checks do not represent complete
infrastructure readiness.

Session isolation requires subsequent authentication
integration tests.
