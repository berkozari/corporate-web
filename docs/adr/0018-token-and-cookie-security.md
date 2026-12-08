# ADR-0018: Token and Cookie Security

## Status

Accepted

## Access Tokens

Use jose and HS256-signed JWT access tokens.

Require a randomly generated 256-bit signing key.

Validate algorithm, issuer, audience, token type,
subject, session identifier, token identifier
and expiration.

Use a default access token lifetime of 900 seconds.

Never issue access tokens beyond session expiration.

Do not include passwords, email addresses,
refresh tokens or authorization roles in JWT claims.

Resolve current authorization state on the server.

## Refresh Tokens

Generate opaque refresh tokens from 32 random bytes.

Use canonical base64url encoding.

Persist only SHA-256 token hashes.

Use a seven-day absolute session lifetime.

Refresh operations must not extend absolute expiration.

## Cookie Security

Use corporate_web_refresh as the refresh cookie name.

Scope the cookie to /api/v1/auth.

Enable HttpOnly and SameSite=Lax.

Enable Secure in production.

Omit the Domain attribute.

Clear cookies using matching security attributes.

Prevent caching of token-related responses.

## Environment Configuration

Require AUTH_JWT_SECRET as a 64-character hexadecimal key.

Do not provide a default signing secret.

Generate local and CI secrets using:

    node scripts/prepare-auth-env.mjs

Preserve existing valid signing keys.

Never commit actual signing keys to Git.

## Verification

Verify environment validation, JWT signing,
claim validation, refresh token generation,
hashing and Express cookie behavior.

## Boundaries

Token verification does not establish session validity.

Session revocation, refresh rotation, replay detection
and authorization require database-backed enforcement.

CSRF protection must be implemented before exposing
cookie-authenticated endpoints.

Production key management and key rotation are
addressed before deployment.

## References

- https://www.rfc-editor.org/rfc/rfc8725.html
- https://www.rfc-editor.org/rfc/rfc9700.html
