# ADR 0069 — Localized public pages

## Status

Accepted.

## Decision

- Resolve public pages by exact locale and canonical slug.
- Require PUBLISHED status and a publication timestamp.
- Keep original content authoritative for English.
- Require stored Turkish page and enabled block translations.
- Exclude disabled blocks.
- Require valid and structurally ready block content.
- Reject unavailable locale variants with HTTP 404.
- Never silently substitute English content for Turkish.
- Read page and block content in a repeatable-read snapshot.
- Return a dedicated public DTO without editorial provenance.
- Derive alternate slugs from available variants of the same page.
- Generate self-referencing canonical URLs.
- Generate hreflang only for available variants.
- Fall back to the localized title and body for missing SEO metadata.
- Use configured site origin rather than the incoming Host header.
- Disable persistent response and server fetch caching initially.
- Keep public requests separate from admin rate-limit counters.
- Preserve the static locale home pages.

## Limitations

Public block rendering is initially text-focused.
Public binary media delivery is a separate concern.
Internal media storage keys and private preview URLs are not exposed.

Old slugs do not redirect automatically.
Revision history and persistent redirect records are deferred.

Publication-time translation completeness is handled in localized publication validation.
