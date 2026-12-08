# ADR-0028: Admin Authentication State

## Status

Accepted

## Decision

- Use Zustand for shared authentication state.
- Use a vanilla store with React selector hooks.
- Keep access tokens and CSRF tokens in memory only.
- Do not persist authentication state.
- Keep refresh credentials in backend-managed HttpOnly cookies.
- Use shared API contracts for authentication responses.
- Separate public and authenticated API requests.
- Track authentication generations to reject obsolete responses.
- Use session-scoped query keys.
- Clear cached data when authentication boundaries change.
- Preserve the session scope during ordinary token rotation.
- Clear cached data when the authenticated role changes.
- Do not automatically retry authentication mutations.

## Security Boundaries

The backend remains responsible for authentication, session
validity, permissions and resource ownership.

Clearing query caches does not undo server-side mutations.

Generation checks prevent obsolete responses from updating
local authentication state but do not prevent browser cookie
changes caused by concurrent HTTP requests.

Login, refresh and logout coordination must therefore be
implemented before enabling automatic session management.

## Deferred Work

- Login page and form integration.
- Session bootstrap.
- Single-flight refresh.
- Cross-tab coordination.
- Protected routes and permission guards.
- Browser authentication integration tests.
