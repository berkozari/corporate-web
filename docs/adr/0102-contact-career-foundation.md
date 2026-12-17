# ADR 0102 — Contact and career data foundation

## Status

Accepted; runtime validation pending until local migration and tests pass.

## Decisions

- Contact submissions, job applications and their notes/events are private editorial records, never public CMS content. No raw IP, user agent, birth date, original CV filename or applicant account is required. Email is not globally unique; duplicate submission policy belongs to the public API.
- Store the privacy notice version and server-generated acknowledgment timestamp. Acknowledgment is not consent or a determination of legal basis. Later services must verify the actual displayed/current notice and supply the server timestamp. Retention periods and deletion policy will be defined separately in contact and career regression checks.
- EN job content is authoritative in JobOpening; TR is a separate translation with independently unique slug. Employment/workplace type, deadline and status are shared. The initial state is DRAFT; the published timestamp denotes current publication only (cleared upon closure). Publication requires full translation, deadline and status checks in the future service. No public endpoints are exposed by this task.
- Submission/application status defaults to NEW and version to zero. Future transition services must lock the parent, check expected version, update status and append the event with the new version in one transaction. Unique parent/version and non-no-op constraints are structural safeguards, not enforcement of the whole transition graph. Notes/events reference optional staff actors, SET NULL on account deletion; parent removal cascades to notes/events as part of future retention.
- Applications restrict deletion of their job. Each application can have at most one CV metadata row. A CV uses the private key career/cv/<document UUID>.pdf, exact PDF MIME, bounded size (5 MiB), SHA-256 and QUARANTINED by default. CLEAN/REJECTED requires a scan timestamp. These metadata checks are not file inspection or malware scanning. Uploads, authorization, scanner integration or fail-closed access, storage cleanup and retention are future tasks. The application cannot be deleted while document metadata remains; the future deletion service must confirm physical object removal before removing metadata. No existing public media library paths or permissions are reused.
- Shared Zod schemas accept only declared fields; status, version, storage key, actor and server timestamps are not accepted in public request payloads. Text is stored as text, not trusted HTML. Escape it at display boundaries. No real personal data in test fixtures or error logs.

## Verification

Append-only migration 20261216090000_contact_career_foundation, contract tests and isolated PostgreSQL replay smoke. All prior migrations are retained. No new dependencies or API routes.
