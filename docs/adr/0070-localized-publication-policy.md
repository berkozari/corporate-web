# ADR 0070 — Localized publication readiness

## Status

Accepted for CORP-008.9.

## Decision

- Require structurally ready English and Turkish content before publishing.
- Require a page translation for the non-default locale.
- Require translations for all enabled blocks.
- Ignore disabled blocks when evaluating publication readiness.
- Validate localized block type, version, content and media references.
- Keep SEO fields optional, preserving localized metadata fallback.
- Reuse the same readiness inspection for admin reports and publication.
- Lock the parent page before publication validation.
- Lock the combined set of referenced media assets in UUID order.
- Reject incomplete publication with HTTP 409.
- Preserve PAGE_BLOCK_NOT_READY for invalid default blocks.
- Use PAGE_TRANSLATION_NOT_READY for other locale readiness failures.
- Keep admin reports advisory and revalidate inside the write transaction.
- Preserve existing published records without automatic migration.
- Keep unpublish available regardless of translation readiness.

## Limitations

Readiness indicates technical completeness, not linguistic accuracy.
Public media delivery and editorial revision history remain separate concerns.
