# ADR-0030: Admin Session Coordination

## Status

Accepted

## Decision

- Restore the session before rendering application routes.
- Deduplicate concurrent refresh operations within each tab.
- Coordinate login, refresh and logout through one Web Lock.
- Fetch a fresh session CSRF token while holding the lock.
- Keep all authentication credentials in memory or HttpOnly cookies.
- Store only a non-secret account-change marker in localStorage.
- Invalidate obsolete local authentication state after account changes.
- Do not transfer access tokens or CSRF tokens between tabs.
- Fail closed when secure browser coordination is unavailable.
- Refresh access tokens before expiry when making protected requests.
- Allow at most one recovery retry for authenticated GET requests.
- Never automatically replay authentication or business mutations.
- Distinguish confirmed logout from uncertain infrastructure failure.

## Security Boundaries

Web Locks coordinate cooperating application contexts within one origin
and storage partition. They do not coordinate different origins,
browser profiles or independent API clients.

A transport timeout does not establish whether the server committed
a mutation. Refresh replay protection remains authoritative.

Account-change markers are coordination signals, not authentication
credentials or proof of session validity.

Browser integration testing and deployment restrictions remain required.
