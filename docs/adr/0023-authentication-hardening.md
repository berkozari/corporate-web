# ADR-0023: Authentication Hardening

## Status

Accepted

## Decision

Reject ambiguous security-sensitive HTTP headers and duplicate authentication cookie names. Do not interpret duplicate Origin headers as a missing Origin. Preserve signed, credential-bound CSRF validation. Clear CSRF and refresh cookies when a verified refresh request is rejected as unauthorized; preserve credentials on transient dependency failures.

Normalize IPv4 and IPv4-mapped IPv6 addresses to one rate-limit identity. Group native IPv6 addresses by /64 (except loopback). Normalize account-limit emails before hashing keys. Invalid client addresses share a fallback bucket.

Keep Express trust proxy disabled until the deployment topology and trusted proxy network are explicitly configured. A deployment behind a proxy will otherwise share the proxy's IP bucket. Never enable unconditional forwarded-header trust.

Keep Redis rate limiting fail-closed with bounded connection and command timeouts. Retain existing fixed-window limits. HMAC-derived keys expire automatically; the new IP key representation may reset existing IP counters once when deployed.

## Verification

Verify ambiguous credentials, CSRF cleanup and IP normalization with unit and HTTP tests. Exercise the real Redis limiter, a deliberately unavailable isolated endpoint and correlated structured HTTP logging in a local or CI smoke test.

## Boundaries

IPv6 /64 grouping is a heuristic and can group unrelated clients or miss wider network rotation. Fixed windows allow boundary bursts and account limits can be abused to deny service. Distributed attacks require further controls. Redis keys remain tied to the CSRF secret and rotation resets limits. Production proxy allowlists, TLS deployment, breached-password screening, MFA, signing key rotation, rate limiter connection pooling and production load testing remain pending. The chosen 10-code-point minimum password policy is below the NIST single-factor recommendation; revisit before production.
