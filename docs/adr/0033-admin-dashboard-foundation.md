# ADR-0033: Admin Dashboard Foundation

## Status

Accepted

## Decision

Use backend health/readiness, current user and paginated sessions as live dashboard data. Use session-scoped keys for private settings and sessions; invalidate affected lists after mutations including uncertain outcomes. Private query retry is disabled because authentication recovery already performs at most one retry. Mutations are explicitly triggered, never automatically replayed. Revoke only other sessions from the session list. Logout-all shares the existing authentication lock and obtains fresh session CSRF. A 401 on logout-all does not prove global revocation.

Settings preserve JSON types and validate the key, group and description. The frontend never submits server-managed properties. Confirm deletes and global logout; backend permissions remain authoritative. Settings are configuration, not secret storage. Use manual refresh and page controls; no polling. Do not show stale private data after a query failure.

## Verification

Unit tests cover input parsing, cache keys, readiness and session revocation eligibility. Real API and browser CRUD and logout-all checks are required. Component-level coverage and full browser regression are extended at milestone closure.
