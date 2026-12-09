# ADR 0062 — Localization architecture

## Status

Accepted for CORP-008.1.

## Context

The corporate website requires English and Turkish
content with consistent locale validation across the
public website, admin application and API.

The existing CMS and page builder currently manage
non-localized content.

## Decision

- Define supported locales in the shared contracts package.
- Support canonical locale identifiers en and tr.
- Preserve English as the default locale.
- Derive the TypeScript locale type from the Zod schema.
- Reject unsupported and non-canonical locale identifiers.
- Use native language labels for language selection.
- Use locale-prefixed public URLs for both languages.
- Integrate next-intl in the public Next.js application
  during a subsequent task.
- Keep application interface messages separate from
  database-managed content translations.
- Keep page identity separate from translated content.
- Preserve existing CMS lifecycle and media guarantees.

## Fallback Policy

Unsupported locale identifiers must not be silently
accepted at validation boundaries.

Detailed routing fallback, content fallback and
publication readiness policies will be implemented
in subsequent CORP-008 tasks.

Missing translations must not be treated as completed
translations.

## Consequences

This task introduces shared configuration and validation
without modifying database schemas, existing API routes
or application routing.

Existing web configuration will consume the shared
locale definitions during the next-intl integration.

Translation persistence, localized slugs, metadata,
block localization and translation management remain
separate implementation tasks.

## Verification

- Build the shared contracts package.
- Verify supported locales and the default locale.
- Verify native locale labels.
- Reject malformed and unsupported locale identifiers.
- Run the workspace quality checks.
