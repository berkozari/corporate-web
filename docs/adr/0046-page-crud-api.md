# ADR-0046: Administrative page CRUD API

## Status

Accepted

## Decision

- Five admin-only bearer routes, default-deny permissions and separate read/write Redis rate budgets. No public lookup.
- Shared request contracts are the canonical input definitions; the API page-input module re-exports them to retain existing service imports.
- Controllers serialize explicit fields and dates; list responses omit body. Actors come only from the authenticated session.
- Create/update/delete reuse the existing draft-only repository and its database conflict handling. No publishing, SEO writes, or reference mutation in this task.
- Keep the existing HTTP body parser limit; request size in bytes can be more restrictive than the 100,000 character content limit.
- Local API smoke uses randomized fixtures and removes only its own records. Do not run against production.
