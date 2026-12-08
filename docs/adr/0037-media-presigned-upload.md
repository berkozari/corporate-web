# ADR-0037: Media presigned upload

## Decision

ADMIN-only bearer endpoints: POST /api/v1/admin/media/uploads (201, filename, mimeType, sizeBytes) and POST /api/v1/admin/media/uploads/:id/complete (200). Explicit media:upload permission and Redis IP/user limits. The create response contains a sensitive staging PUT URL, required Content-Type, size and expiry. Do not log URLs. Sign Content-Length and Content-Type for 300 seconds. Accept JPEG, PNG and WebP up to 8 MiB. Browser supplies Content-Length automatically for a sized File body.

Completion locks the owned database row, verifies expiry, bounds streaming reads, checks signature bytes and computes SHA-256. Write the same snapshot to private original storage, then mark UPLOADED. Repeated completion of UPLOADED returns the persisted summary. No public serving or READY transition yet. Keep staging until expiry; cleanup and abandoned upload reconciliation are deferred. Storage and database writes are not atomic across systems; a failed commit can leave a private orphan. Bound concurrent completions per process. Signature bytes are not full decoding, malware scanning or decompression protection.

Actual provider enforcement of signed headers is a required local smoke gate. Browser CORS, full OpenAPI/shared contract publication, browser integration and production quotas are deferred to media API/UI tasks. Do not expose this unfinished workflow publicly.
