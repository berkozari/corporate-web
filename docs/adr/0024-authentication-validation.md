# ADR-0024 — Authentication lifecycle validation

Status: Accepted

## Context

Independent unit and integration tests validate authentication components. A real HTTP lifecycle can expose incompatible assumptions between endpoints, cookies, token rotation, database persistence, and authorization.

## Decision

- Keep existing unit, integration, and smoke tests and add a full HTTP lifecycle smoke test against local PostgreSQL and Redis.
- Carry actual CSRF and refresh cookies across requests; do not manufacture credentials for the lifecycle. Supertest's in-process transport does not prove browser cookie enforcement or production TLS behavior.
- Validate concurrent initial-admin bootstrap against a randomly named, migrated, isolated local PostgreSQL database. Never remove or alter the existing admin to test the empty-database path. The local database role must have CREATEDB privileges. The test only drops its own generated database.
- Run static architecture audit, existing quality gates, migration drift check, and the smoke suite before merge. Run runtime smoke in CI against compiled application artifacts.
- Do not log generated credentials or environment secrets. Keep Redis rate-limit keys until their normal TTL expiry.

## Consequences

The bootstrap race requires local PostgreSQL, database creation privileges, and existing migrations. Forced process termination may leave the temporary database or temporary user fixture behind; normal completion and caught failures attempt cleanup. The tests are not a penetration test or production release approval. Browser cross-tab refresh coordination, reverse-proxy trust and TLS deployment verification remain separate deployment concerns.
