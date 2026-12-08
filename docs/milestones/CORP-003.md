# CORP-003 — Authentication & Authorization

## Scope

| Task   | Deliverable                                                       |
| ------ | ----------------------------------------------------------------- |
| 003.1  | Authentication architecture and threat model                      |
| 003.2  | User, AuthSession and ConsumedRefreshToken models                 |
| 003.3  | Argon2id password policy and initial admin bootstrap              |
| 003.4  | HS256 access JWT, opaque refresh credential and cookies           |
| 003.5  | Login, signed double-submit CSRF and rate limiting                |
| 003.6  | Atomic refresh rotation and replay revocation                     |
| 003.7  | Current user, logout and session management                       |
| 003.8  | Default-deny RBAC and administrator settings API                  |
| 003.9  | Credential parsing, IP normalization, proxy and logging hardening |
| 003.10 | Lifecycle, bootstrap race, static audit and final regression      |

## Verification gates

From the workspace root, with local development infrastructure running and a disposable development database configured:

- `pnpm verify:corp-003`
- `pnpm docs:check` and `pnpm verify`
- `pnpm db:migrate:diff`
- `pnpm db:smoke:auth-models`, `pnpm db:smoke:admin-bootstrap`, `pnpm db:smoke:login`, `pnpm db:smoke:refresh`, `pnpm db:smoke:sessions`, `pnpm db:smoke:rbac`, `pnpm smoke:auth-hardening`
- `pnpm db:smoke:auth-lifecycle` and `pnpm db:smoke:bootstrap-race`
- `git diff --check` and successful GitHub Actions quality gate

The lifecycle smoke requires PostgreSQL and Redis. The race smoke requires local PostgreSQL on port 5435, the existing local database credentials, and permission to create and drop a dedicated temporary database. Results are recorded in local command output and CI; this document is not evidence of a completed run or merge.

## Security decisions

- No public registration; initial administrator created by bootstrap CLI. Roles are ADMIN, EDITOR and AUTHOR; protected endpoints read the current database role and session state.
- Argon2id; minimum password length 10, maximum 128 Unicode code points. This is the project-selected policy, not a claim of compliance with stronger single-factor password recommendations.
- Access token maximum lifetime 15 minutes; opaque refresh token stored as a SHA-256 hash, rotated atomically, with a seven-day absolute session lifetime. Replay revokes the affected session, not unrelated sessions.
- Cookie-backed authentication mutations use origin validation and signed session-bound CSRF. Bearer-only settings operations use explicit permission checks. No trust of forwarded IP headers until deployment topology is verified.
- Redis authentication rate limits fail closed. IPv6 identities are grouped by /64. Secrets, request credentials and sensitive request payloads are excluded from normal HTTP logs.

## Remaining security work

MFA, recovery, breached-password screening, key rotation operations, browser and cross-tab coordination, account lifecycle administration, production TLS and proxy configuration, audit history, retention and cleanup jobs, independent penetration testing and production performance verification remain outside CORP-003. Strict replay detection can revoke a session after overlapping refresh requests or an ambiguous network failure. Session revocation blocks subsequent protected requests, not requests already authorized and running.

## Closure

Merge only after local gates and the GitHub Actions quality gate succeed. Continue with CORP-004 — Admin Foundation on a new branch after merge.
