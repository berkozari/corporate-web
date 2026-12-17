# ADR-0020: Refresh Token Rotation and Replay Detection

## Status

Accepted

## Decision

Use single-use opaque refresh credentials. Rotate the current SHA-256 hash
and persist its consumed hash in the same PostgreSQL transaction.
Use Read Committed isolation, lock the user before the session, and reread
session state after acquiring locks. Future session mutation paths must use
compatible locking and recheck state under lock.

Return an explicit replay outcome from the transaction rather than throwing
an authentication exception inside it. The service returns HTTP 401 only
after replay revocation has committed. Unknown credentials do not revoke
other sessions. Never extend absolute session expiration.

## HTTP Security

Require a trusted Origin and signed session-bound CSRF credentials. Rotate
the CSRF token and refresh cookie on success. Return the same safe response
shape as login. Reject invalid credentials with a generic 401, clear the
refresh cookie for rejected session credentials, and mark responses no-store.
Use an IP-based Redis limit of 120 refresh attempts per 15-minute window.
Redis failure fails closed. Missing credentials and CSRF failures do not
perform a database lookup. Do not accept refresh credentials in request bodies.

## Consequences

Strict replay handling revokes a session even when a legitimate client sends
concurrent requests with the same refresh token. The admin client must
coordinate refresh across tabs and must not blindly retry a refresh after
an ambiguous network failure. Lost responses can require reauthentication.
The final delivery of a token cannot be atomic with a database commit.

Existing access tokens are cryptographically valid until expiration; session
revocation must be enforced by database-backed authentication middleware in
session management and session revocation. Cleanup must preserve consumed token history for
the lifetime of the session. Key rotation and production deployment hardening
remain future work.

## Verification

Test service outcomes, HTTP security, transaction persistence, concurrent
requests, absolute expiration, inactive accounts and session isolation.
Run the real PostgreSQL/Redis smoke test in CI after migrations.
