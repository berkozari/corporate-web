# ADR 0117 — Managed site configuration

## Decision

Use the existing private `SystemSetting` row `site.configuration` for the versioned bilingual configuration. No new table or dependency. Legacy seeded keys are unchanged; public precedence is deferred to public site configuration. The generic settings service denies creation, update and deletion of the reserved key. Generic reads remain ADMIN-only and the editor displays the managed key read-only.

Dedicated authenticated GET and PUT use existing settings permissions and a dedicated rate limit. PUT uses a transaction advisory lock (13013, 5), expected version, and sorted asset row locks before validating READY IMAGE references. Reuse the existing attach/detach helpers. Both logo and favicon may reference the same asset under distinct owners. Configuration and references commit together. No storage bytes are published by this change. Public media delivery, favicon rendering, theme application, locale resolution and cache invalidation are deferred to public site configuration; READY IMAGE is a selection criterion, not a public delivery guarantee.

## Verification

Run contracts, HTTP/RBAC and editor tests, generic service regressions and local transaction smoke. The smoke uses synthetic DB rows and rolls back; it does not upload files or test public delivery. Real concurrent requests and deletion protection should be checked in browser/local acceptance. Do not run on production databases.
