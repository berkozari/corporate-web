# ADR 0063 — Translation database models

## Status

Accepted for CORP-008.2.

## Context

The existing CMS and page builder store page content,
SEO metadata and structured block data in Page and
PageBlock records.

Localization must preserve existing content and APIs.

## Decision

- Keep English as the canonical default content locale.
- Keep existing Page and PageBlock content authoritative
  for the default locale.
- Store non-default content in PageTranslation and
  PageBlockTranslation.
- Use composite primary keys for owner and locale.
- Enforce localized slug uniqueness.
- Restrict translation tables to the supported
  non-default locale, currently tr.
- Preserve shared page identity, publication status,
  block type, position and visibility.
- Enforce relational integrity using foreign keys.
- Cascade translation deletion from the parent record.
- Apply the existing content size and JSONB constraints.

## Migration Strategy

The migration is additive.

No existing rows are modified, removed or duplicated.
No translation backfill is performed.

The existing public and admin APIs remain unchanged.

## Application Responsibilities

Future translation services must:

- Validate locale identifiers using shared contracts.
- Apply existing authorization and draft-only rules.
- Acquire the existing parent page transaction lock.
- Validate complete block content using the registry.
- Enforce compatibility with the parent schema version.
- Manage media references transactionally.
- Validate reserved slugs and routing policies.
- Detect missing and incomplete translations.

The database constraints do not enforce all of these
application-level requirements.

## Consequences

Default-language content has a single source of truth.

Adding another locale or changing the canonical default
locale requires an explicit migration and policy review.

Translated content is not automatically public or ready
for publication. Translation APIs, media integration,
fallback and publication policies remain deferred.
