# Application security

## Authentication and authorization

The API is the authoritative security boundary. Access JWTs are validated against the expected algorithm, issuer, audience, token type, lifetime and active database session. Refresh credentials are rotated and held in HttpOnly cookies. Cookie-backed mutations validate the request origin and CSRF token. Protected routes enforce explicit permissions; the administration UI is not a substitute for server-side authorization.

## Input and data boundaries

- Shared schemas bound request payloads, pagination, structured rich text and supported URL schemes. Render content as data rather than executable HTML.
- Repository operations use parameterized queries and scope resource access to its parent and owner where applicable. Publication and media references are managed within their domain transactions.
- Uploads are staged and checked for ownership, size, type and processing state. Private documents and draft previews require authorized delivery. Public responses expose only published content.
- Request and error logging uses safe serializers; credentials, arbitrary payloads and personal submission data must not appear in logs. Administrative responses use private/no-store cache policy.
- Redis rate limits, queue boundaries and bounded background operations protect shared resources. Maintenance commands use explicit confirmation and target validation.

## Operational responsibilities

Audit evidence is best-effort and is not a tamper-proof transactional audit trail. Retention, access to log sinks, database privileges, external storage policies and transport protection require separate operational controls. See [infrastructure security](security-infrastructure-audit.md), [retention](analytics-retention.md) and [production operations](production-operations.md). No penetration-test or compliance certification is asserted.
