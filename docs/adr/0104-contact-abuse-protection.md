# ADR 0104 — Contact abuse protection

## Decision

Keep the existing pre-parser IP budget (20 requests per 900 seconds), strict JSON body limit, origin checks and notice validation. The public request extends the existing strict contact contract with an optional `website` honeypot: only the empty string is valid. A nonempty value returns generic validation failure; there is no fake acceptance. The field is never persisted. The future UI must hide it from normal users and assistive technology, avoid autofill and not make it required.

After validation and before any database write, an atomic Redis Lua operation checks a duplicate reservation and two fixed-window quotas (5 eligible submissions per normalized email and 300 site-wide per 900 seconds). Keys are HMAC-SHA256 with separate labels and a dedicated namespace, using the existing CSRF secret. No raw personal data is stored in Redis. Only the abuse identity normalizes email case and text NFC/whitespace; original persisted values are unchanged. Duplicate reservations last 600 seconds. Duplicate requests receive 409 CONTACT_DUPLICATE_SUBMISSION with Retry-After; quota exhaustion receives 429. Denied duplicates do not consume the second-stage quotas, but every request consumes the IP budget. No claims about email ownership are made.

The reservation is kept even if a database write fails or its outcome is unknown: do not automatically release it or return success without a committed write. Redis errors fail closed. Redis and PostgreSQL are not one transaction; this is bounded duplicate suppression, not durable exactly-once delivery or a general idempotency API. Redis restart, eviction, secret rotation and expiry can allow repeated submissions. Windows and global capacity must be tuned for the deployment; unverified email quotas may be abused to deny legitimate users and honeypots can be bypassed. No IP/email reputation provider, external CAPTCHA or content-based spam classifier is introduced. Do not log raw request data, keys or identity digests. Production monitoring and privacy retention are deferred to later tasks.

## Verification

Run `pnpm contact:test:submission`, `pnpm contact:test:abuse`, `pnpm contact:smoke:submission`, `pnpm contact:smoke:abuse`, and `pnpm verify`. The smoke uses a fresh HMAC secret and synthetic fixture identities; it seeds/deletes only its own Redis abuse keys. The expiry check simulates expiration by deleting a test reservation instead of sleeping. No database migration or new dependency is required.
