# ADR-0015: Authentication Architecture

## Status

Accepted

## Context

Corporate Web provides a public corporate website
and a restricted content management administration panel.

Authentication must support secure session management,
role-based authorization and immediate session revocation.

## Decision

Use short-lived JWT access tokens and rotating opaque
refresh tokens with database-backed sessions.

Do not expose public user registration endpoints.

Create the initial administrator through an explicit
and secure bootstrap command.

## Password Security

- Use Argon2id password hashing.
- Use unique cryptographically generated salts.
- Start with at least 19456 KiB memory cost.
- Start with at least two iterations.
- Start with parallelism of one.
- Benchmark parameters before production deployment.
- Require passwords of at least ten characters.
- Support passwords up to 128 characters.
- Do not silently truncate passwords.
- Do not impose arbitrary composition rules.
- Never store or log plaintext passwords.

## Access Tokens

- Use signed JWT access tokens.
- Use the jose library.
- Use HS256 with a randomly generated key of at least 256 bits.
- Restrict verification to the configured algorithm.
- Validate issuer, audience, expiration and token type.
- Use a default lifetime of fifteen minutes.
- Include subject, session ID and token ID claims.
- Never include confidential user information.
- Store browser access tokens in application memory.

## Refresh Tokens

- Use opaque tokens generated from 32 random bytes.
- Encode tokens using base64url.
- Store only SHA-256 token hashes.
- Deliver refresh tokens through HttpOnly cookies.
- Rotate refresh tokens after successful refresh operations.
- Persist consumed token hashes until session expiration.
- Detect consumed token reuse.
- Revoke the affected session when replay is detected.
- Reject unknown tokens without revoking unrelated sessions.

## Session Management

- Use PostgreSQL as the authoritative session store.
- Allow multiple sessions per user.
- Use a seven-day absolute session lifetime.
- Do not extend the absolute lifetime during rotation.
- Perform refresh rotation atomically.
- Prevent concurrent requests from consuming the same token.
- Persist replay-triggered revocation before returning errors.
- Revoke sessions during logout.
- Revoke all sessions during password changes.
- Check session and user status on protected requests.
- Reject access tokens associated with revoked sessions.

## Cookie Security

- Enable HttpOnly for refresh cookies.
- Enable Secure for HTTPS deployments.
- Use SameSite=Lax by default.
- Scope refresh cookies to the authentication API path.
- Omit the Domain attribute to create host-only cookies.
- Clear cookies using matching path and security attributes.
- Never transmit refresh tokens in response bodies.

## CSRF Protection

- Use the signed double-submit cookie pattern.
- Bind CSRF tokens to authentication sessions.
- Use a temporary pre-session for login protection.
- Replace pre-session identifiers after successful login.
- Require CSRF headers on cookie-authenticated mutations.
- Validate browser request origins.
- Use a separate secret for CSRF token signing.

## Authorization

Define the following initial roles:

- ADMIN
- EDITOR
- AUTHOR

Enforce authorization on the API server.

Use role-based permissions and resource ownership
checks where applicable.

Frontend route guards are not security boundaries.

## Rate Limiting

Use Redis-backed distributed rate limiting.

Protect login, refresh and administrative endpoints.

Apply both account-based and IP-based login limits.

Do not silently disable authentication protection
when Redis is unavailable.

## Logging

Never log passwords, access tokens, refresh tokens,
cookie values, authorization headers or CSRF tokens.

Log authentication outcomes using safe identifiers.

Use generic login failure responses to reduce
account enumeration risks.

## Architecture Boundaries

Retain the existing controller, service and repository
architecture.

Keep database operations inside repositories.

Keep business rules inside services.

Use shared contracts without exposing persistence models.

## Consequences

Database-backed session checks add a database operation
to protected requests.

This trade-off provides immediate revocation and current
authorization state.

Strict refresh replay detection may revoke a session
during concurrent refresh attempts.

The admin client must coordinate refresh operations
within and across browser tabs.

## Alternatives Considered

- Stateless JWT-only authentication.
- Browser localStorage token persistence.
- Public self-registration.
- Redis-only session persistence.

These alternatives are not selected for the initial
CMS authentication architecture.

## Future Considerations

- Multi-factor authentication.
- Password reset and account invitations.
- External identity provider integration.
- Signing key rotation.
- Session cleanup and retention policies.
- Permission-based authorization expansion.

## References

- https://www.rfc-editor.org/rfc/rfc8725.html
- https://www.rfc-editor.org/rfc/rfc9700.html
- https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html
