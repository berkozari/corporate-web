# ADR-0016: Authentication Persistence

## Status

Accepted

## Context

Authentication requires durable user identities,
revocable sessions and refresh token replay detection.

## Decision

Use PostgreSQL and Prisma as the authoritative
authentication persistence layer.

## Models

### User

Store user identity, password hash, display name,
role and account activation status.

Default new accounts to the AUTHOR role.

Do not persist plaintext passwords.

Normalize email addresses before persistence.

### AuthSession

Allow multiple sessions per user.

Store only SHA-256 refresh token hashes.

Track absolute expiration, last usage and revocation.

Do not persist access tokens.

### ConsumedRefreshToken

Persist hashes of previously consumed refresh tokens.

Associate consumed tokens with their original session.

Retain token history throughout the session lifetime.

## Constraints and Indexes

- Unique user email addresses.
- Unique current refresh token hashes.
- Unique consumed refresh token hashes.
- Foreign key constraints for authentication relations.
- Composite index for user session queries.
- Index for expired session cleanup.
- Index for consumed token session lookups.

## Data Integrity

The authentication service must enforce:

- Canonical email normalization.
- Valid SHA-256 token hash format.
- Absolute session expiration.
- Consistent revocation timestamp and reason.
- Atomic refresh token rotation.
- Separation of current and consumed token hashes.

These business invariants are not fully enforced
by the initial Prisma schema.

## Referential Actions

Deleting a user cascades to authentication sessions.

Deleting a session cascades to consumed refresh tokens.

Prefer account deactivation over physical user deletion
during normal administrative operations.

## Security Boundaries

Do not expose persistence models directly through API responses.

Never include password hashes or refresh token hashes
in public response contracts.

Create the initial administrator using an explicit
bootstrap operation.

## Verification

Use transaction-isolated PostgreSQL smoke tests
to verify database constraints and relationships.

Roll back verification fixtures.

## Future Considerations

- Expired session cleanup jobs.
- Authentication audit events.
- Multi-factor authentication.
- Account invitation and password recovery.
