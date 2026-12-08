# Authentication Security

## Scope

Authentication protects the Corporate Web
administration panel and restricted API resources.

The public website does not require an authenticated
session for publicly available content.

Public user registration is disabled.

## Authentication Flow

1. Obtain a pre-session CSRF token.
2. Submit credentials with the CSRF header.
3. Validate request origin and rate limits.
4. Validate credentials using Argon2id.
5. Verify that the user account is active.
6. Create a database-backed authentication session.
7. Issue a short-lived access token.
8. Set the HttpOnly refresh cookie.
9. Replace the pre-session CSRF binding.
10. Return safe user information.

## Refresh Flow

1. Read the refresh token from the cookie.
2. Validate CSRF protection.
3. Hash the refresh token.
4. Locate the corresponding session or consumed token.
5. Validate the user and session status.
6. Rotate the token in an atomic operation.
7. Persist the consumed token hash.
8. Issue a new access token and refresh cookie.

Refresh token rotation must preserve the absolute
session expiration date.

## Replay Detection

Previously consumed refresh tokens must not be accepted.

Reuse of a known consumed token revokes its session.

The revocation must remain committed even when the
authentication operation returns an error.

Unknown token hashes must not revoke arbitrary sessions.

## Protected Requests

1. Extract the bearer token.
2. Verify the signature and required claims.
3. Validate the user and session state.
4. Evaluate current server-side authorization.
5. Continue only when access is permitted.

## Session Revocation

Support the following operations:

- Logout from the current session.
- Logout from all sessions.
- Revoke an individual owned session.
- Reject revoked and expired sessions.
- Invalidate sessions after password changes.
- Reject inactive users.

## Browser Security

Keep access tokens in application memory.

Store refresh tokens in HttpOnly cookies.

Never store authentication tokens in localStorage
or sessionStorage.

Coordinate refresh operations across browser tabs.

Use exact trusted CORS origins with credentials.

Use HTTPS in production.

Prefer same-site deployment of the admin panel and API.

## Security Failure Responses

| Condition                       | HTTP status |
| ------------------------------- | ----------- |
| Invalid request                 | 400         |
| Invalid credentials             | 401         |
| Invalid or expired token        | 401         |
| Revoked session                 | 401         |
| Missing authentication          | 401         |
| Insufficient permission         | 403         |
| Invalid CSRF token              | 403         |
| Rate limit exceeded             | 429         |
| Required dependency unavailable | 503         |

## Required Test Scenarios

- Valid and invalid credentials.
- Inactive user rejection.
- Unknown email and invalid password response consistency.
- Password hash verification.
- JWT expiration and signature validation.
- Invalid issuer and audience.
- Refresh token rotation.
- Concurrent refresh attempts.
- Consumed refresh token replay.
- Unknown refresh token rejection.
- Session expiration.
- Current session revocation.
- All-session revocation.
- Role and ownership enforcement.
- CSRF validation.
- Rate limiting.
- Sensitive data exclusion from logs.

## Architecture Reference

ADR-0015: Authentication Architecture.
