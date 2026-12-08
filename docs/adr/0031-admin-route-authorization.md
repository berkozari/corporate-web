# ADR-0031: Admin Route Authorization

## Status

Accepted

## Decision

- Protect the admin layout using RequireAuth.
- Restrict the login route using GuestOnly.
- Use explicit permission-based route guards.
- Mirror the existing backend settings permission policy.
- Deny unknown roles and permissions by default.
- Require every declared permission.
- Render a forbidden page for authorization failures.
- Hide protected content during authentication transitions.
- Provide recovery actions for uncertain session state.
- Preserve the login form while sign-in is pending.
- Use fixed internal redirect destinations.
- Do not trust user-supplied redirect URLs.

## Security

Frontend guards control presentation and navigation.

The backend remains responsible for session validation,
current roles, permissions and resource ownership.

Frontend permissions reflect the latest accepted local
authentication state. The backend may reject requests
before a role change becomes visible in the frontend.

## Verification

Use permission unit tests and React Router integration tests.

Verify actual browser navigation, session restoration
and cross-tab logout before milestone closure.
