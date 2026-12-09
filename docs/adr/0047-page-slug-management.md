# ADR-0047: Page slug management

## Status

Accepted

## Decision

- Share deterministic ASCII slug generation across the API and future admin forms. Normalize Turkish letters, strip combining marks, collapse separators, limit to 150 characters and use `page` when no ASCII characters remain.
- Keep slug required for CRUD requests; generation and availability are advisory, not automatic allocation. Changing a title does not change its slug.
- Apply a fixed reserved route list to create and explicit slug updates. Keep the canonical read schema unchanged so legacy data remains readable. The reserved policy is enforced at the application boundary, not a new SQL constraint; direct database writers must respect it. Audit existing reserved rows before enabling public routing.
- Add an ADMIN-only, rate-limited, no-store GET availability endpoint, ordered before the UUID detail route. Accept exactly one of title or canonical slug plus optional edit exclusion. Query at most 21 candidates in one database operation and suggest the first available candidate or null. An exclusion is an advisory edit hint, never a reservation or authorization override.
- Retain the existing global unique SQL constraint and 409 conflict mapping. No migration or dependency change. No redirects, public routing, or automatic slug mutation in this task.
