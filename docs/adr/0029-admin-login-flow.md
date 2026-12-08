# ADR-0029: Admin Login Flow

## Status

Accepted

## Decision

- Provide a dedicated login page outside the admin layout.
- Use React Hook Form and Zod for form validation.
- Normalize email addresses without modifying passwords.
- Obtain a fresh pre-session CSRF token before each login attempt.
- Prevent concurrent login operations within the application.
- Store successful authentication results in the existing Auth Store.
- Do not persist passwords or authentication credentials.
- Do not place login credentials in the mutation cache.
- Never automatically retry login requests.
- Render generic authentication errors.
- Redirect successful sign-in to the dashboard.

## Verification

Use isolated service tests and React Testing Library component tests.

## Deferred Work

Session restoration, cross-tab coordination, protected routes,
logout UI and browser authentication regression are implemented
in subsequent tasks.

Client-side submission locks do not coordinate separate browser tabs.
The backend remains the authoritative authentication boundary.
