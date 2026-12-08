# ADR-0017: Password Security and Admin Bootstrap

## Status

Accepted

## Decision

Use Argon2id for password storage and an explicit
command-line operation to create the initial administrator.

## Password Policy

- Minimum password length: 10 Unicode code points.
- Maximum password length: 128 Unicode code points.
- Argon2id memory cost: 19456 KiB.
- Time cost: 2.
- Parallelism: 1.
- Hash length: 32 bytes.
- Automatically generated unique salts.
- No password trimming or silent truncation.

Benchmark hashing parameters before production deployment.

## Initial Administrator

Create the initial administrator using the bootstrap CLI.

Do not expose public registration.

Read passwords through standard input without terminal echo.

Do not accept passwords through command-line arguments.

Do not persist bootstrap credentials in environment files.

## Idempotency

Repeated bootstrap operations for the same active
administrator must not modify existing credentials.

Never elevate existing users through bootstrap.

Never reactivate disabled accounts through bootstrap.

Reject additional administrator creation.

## Concurrency

Use a PostgreSQL transaction-level advisory lock.

Reserve advisory lock key pair 1129271888 and 3
for initial administrator creation.

Perform administrator existence checks and creation
inside the same transaction.

Use Read Committed isolation for bootstrap transactions.

Perform password hashing before acquiring the lock.

## Verification

Use password security and bootstrap service unit tests.

Verify repository behavior against PostgreSQL.

Roll back all database smoke test fixtures.

Do not create persistent administrators in CI.

## Security Boundaries

The bootstrap command requires trusted operational access.

Authentication, session management and authorization
are implemented in subsequent tasks.

Concurrent bootstrap integration testing, breached-password
screening and production hashing benchmarks remain pending.

## References

- https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- https://www.postgresql.org/docs/17/explicit-locking.html
