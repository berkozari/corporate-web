# ADR 0103 — Public contact submission

Status: Accepted for CORP-012.2.

## Decision

- `POST /api/v1/public/contact` accepts the strict foundation contact contract. A successful committed write returns HTTP 201 with `{ "success": true, "data": { "accepted": true } }`. No public retrieval endpoint, receipt ID, personal data, or internal workflow fields are returned.
- The endpoint has a dedicated 64 KiB uncompressed UTF-8 JSON parser, before the shared application parsers. Unknown query parameters and non-JSON content are rejected. The existing configured CORS origin allowlist is checked for requests with an Origin header. This is not a substitute for bot protection.
- A separate HMAC-keyed Redis IP budget permits 20 attempts in 15 minutes, including invalid requests. Redis failures fail closed. Trust proxy remains disabled; do not trust arbitrary forwarding headers. Deployment behind a proxy must review effective client identity and shared budgets.
- `CONTACT_PRIVACY_NOTICE_VERSION` is optional configuration; unset disables writes (503). Configure it only when the actual localized notice is available, and rotate on changes. A stale version returns 409. Acknowledgment is not a claim of consent or legal compliance. The server owns the timestamp and the initial NEW status/version 0. No fake transition event is created.
- Contact data is written using explicit field mapping; no IP, cookie, raw request, or authentication identity is stored. No public record ID, PII or validation detail is returned. Existing safe application error handling and no-store policy apply. No email or outbox side effect is performed.
- Duplicate valid submissions are possible; clients must not automatically retry uncertain writes. Honeypot, enhanced abuse controls, privacy text UI, email and retention are subsequent tasks. Treat this branch as development-only until the planned controls are complete.

## Verification

Run `pnpm contact-career:test:contracts`, `pnpm contact:test:submission` and `pnpm contact:smoke:submission`. The smoke runner injects a synthetic notice version into its child process only, uses an independent HMAC key and deletes only generated test email records. No Redis flush or database reset. Local PostgreSQL/Redis required. Generate and verify the OpenAPI spec after building contracts.
