# ADR-0041: Administrative media library

## Decision

Media read and metadata update are ADMIN-only and use existing bearer-session validation and separate media-library Redis limits (600 requests/IP, 300/user per existing rate-limit window). Any ADMIN can read and edit visible media; upload completion retains ownership. Hide DELETING/DELETED assets. Offset pagination uses a stable ID tie-breaker and a repeatable-read snapshot. Search treats SQL LIKE wildcard characters literally. Select explicit response fields, never expose storage keys, owner session identifiers, processing tokens or raw BigInt. Shared response contracts cover both upload and library endpoints; server upload validation remains stricter than the transport shape.

Preview signs only an existing READY WebP variant for 60 seconds. API and signed GET request no-store caching; the integration smoke verifies object storage honors the response overrides. URLs are bearer capabilities: do not persist or log them, avoid referrer leakage, and use HTTPS in production. Revoking an API session does not revoke a previously issued URL. Do not expose originals. The media library has no public routes. Deletion, browser upload CORS, admin UI and retention/reconciliation are separate tasks.
