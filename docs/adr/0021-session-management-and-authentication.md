# ADR-0021: Session Management and Authentication

## Status

Accepted

## Decision

Verify signed access tokens and resolve their active session and active user
from PostgreSQL on every protected request. Use the current database role.
Return only safe user and session fields; never expose credential hashes.

List only the caller's active sessions with bounded pagination and deterministic
ordering. Mark the session associated with the bearer credential as current.

Logout requires a trusted Origin and cookie-bound CSRF. A valid signed CSRF
credential for a consumed refresh token may revoke its original session, so a
concurrent refresh cannot prevent logout. Unknown valid-format cookies are a
no-op after CSRF validation. Missing cookies return 401. Clear cookies only
after successful repository completion, including CSRF and pre-session cookies.

Logout-all requires both a valid bearer session and its current refresh cookie,
plus trusted Origin and CSRF. Recheck their binding under the user lock. Revoke
all unrevoked sessions of that user, including expired records. Preserve existing
revocation reasons. Individual revocation requires a bearer token and active
owned target; missing, expired, revoked or foreign targets return 404. This
bearer-only route never changes ambient browser cookies. A client revoking its
current session must discard local access state; it may call cookie logout to
clear remaining cookies.

## Concurrency

Serialize authentication mutations with a user-first row lock, consistent with
login and refresh rotation. Recheck the calling session after acquiring locks
for protected mutations. A request authorized before revocation may already be
in flight; subsequent requests fail. Future user/account mutation paths must
observe compatible locking and session revocation rules.

## Operational Boundaries

Use a dedicated Redis IP mutation limit of 60 per 15 minutes; fail closed when
Redis is unavailable. Browser logout-all must coordinate with refresh. Role
permissions and resource ownership beyond session ownership are future work.
No schema migration is required. Use only non-production fixture databases
for the smoke test. A crashed smoke process can leave temporary fixture users.
