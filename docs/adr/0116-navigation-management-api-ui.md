# ADR-0116: Navigation management API and UI

## Status

Accepted (verification pending)

## Decision

Expose ADMIN-only list, create, detail and complete replacement endpoints. Creation is disabled by default. One menu per location; no menu deletion endpoint is needed because a location may be disabled and emptied. Reuse bearer authentication and the existing job-opening management rate-limit budget for now. Writes use the menu version and the repository transaction. Responses are private/no-store. The editor locks after an ambiguous write until the user reloads. Session-scoped queries and the existing authenticated request boundary prevent cross-session results. Parent selection excludes descendants; ordering is sibling-local; subtree deletion requires confirmation. CMS targets use a UUID field initially, not a page-picker. Public delivery, caching, published-page filtering and dedicated navigation rate limits are later work.

## Verification

Run contract tests, editor utility tests, database repository smoke tests and the workspace quality gate. Router unit tests use mocked authentication and persistence; editor integration tests use a mocked API. Verify real authentication and HTTP behavior in the local environment before milestone closure.
