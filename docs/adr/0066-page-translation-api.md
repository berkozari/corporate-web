# ADR 0066 — Page translation API

## Status

Accepted for CORP-008.5.

## Decision

- Keep default-locale content in the existing Page model.
- Expose non-default translations through admin-only routes.
- Reuse existing CMS permissions and rate limiting.
- Validate request parameters and full content payloads.
- Reject unsupported locales, reserved slugs and unknown fields.
- Use POST for creation and PUT for complete replacement.
- Return 409 for duplicate translations and localized slug conflicts.
- Acquire the existing parent page row lock before mutations.
- Require DRAFT for translation creation, replacement and deletion.
- Update parent page provenance in the same transaction.
- Keep draft translation reads available to authorized administrators.
- Return only persisted translations without automatic fallback.
- Mark authenticated successful responses as private and no-store.

## Scope

Page title, slug, body and SEO fields are translatable.

Block translations, translated media references, public rendering,
language-specific slug resolution and publication completeness
remain separate tasks.

## Verification

Run shared contract tests, API regression checks and the local
HTTP smoke test. No migration is introduced.
