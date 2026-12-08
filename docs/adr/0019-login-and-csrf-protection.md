# ADR-0019: Login and CSRF Protection

## Status

Accepted

## Decision

Use explicit login with normalized email, Argon2id verification and PostgreSQL sessions.
Use the same generic error for unknown users, incorrect passwords and disabled accounts.
Verify a dummy hash for unknown users to reduce timing differences; this does not guarantee constant end-to-end timing.
Recheck account activation and password hash under a user row lock before session persistence.

Use signed double-submit CSRF with a separate 256-bit key, a random pre-session identifier, expiry, strict Origin checks on login and a custom fetch header for CSRF issuance.
Bind authenticated CSRF to the current refresh credential hash and replace it when the refresh credential rotates.
Use host-only cookies with Secure and __Host- prefixes for CSRF cookies in production.

Use Redis fixed-window limits: 30 login attempts per IP, 10 per normalized email and 60 CSRF fetches per IP, each per 15 minutes.
Count all login attempts that pass CSRF and request validation. Return 429 with Retry-After on quota exhaustion and 503 on Redis failure.

## Operational boundaries

- Do not enable arbitrary proxy trust. Configure trusted proxy hops and IPv6 network aggregation before public deployment.
- Rate limiting uses a short-lived Redis connection and atomic Lua on the existing standalone Redis instance. Connection reuse and cluster compatibility are future work.
- No refresh, logout, session authorization or public registration endpoint is introduced here.
- Login may create another session for an already signed-in user; existing sessions are not revoked here.
- CSRF issuance for a refresh credential does not prove that the credential or session is valid. The future refresh endpoint must validate both and implement replay detection.
- Real database smoke tests commit temporary fixtures, then delete only those fixtures; an interrupted test may require manual cleanup of verification users. Rate-limit keys expire automatically.
- The initial password policy remains 10 characters; review MFA, breached password screening and production password requirements before deployment.
