# ADR 0067 — Translation management UI

## Status

Accepted for CORP-008.6.

## Decision

- Integrate translation management with the existing admin Page Editor.
- Require a saved page before entering translation management.
- Preserve the canonical default-locale content in Page Editor.
- Manage Turkish page translations using the existing authenticated API.
- Scope translation queries to session identity and page identity.
- Read the latest page status when opening the manager.
- Disable translation mutations for published pages.
- Require explicit save, cancel and delete confirmation.
- Generate a canonical slug for new translations.
- Preserve manually edited slugs.
- Validate complete replacement payloads with shared contracts.
- Convert empty SEO fields to null.
- Prevent duplicate submissions with an immediate mutation lock.
- Reuse the parent editor navigation and mutation guards.
- Require data review after rejected or uncertain mutations.
- Invalidate the page query family after translation mutations.
- Never automatically retry a translation mutation.

## Limitations

Translation existence is not a publication readiness guarantee.

Concurrent editorial overwrite detection, translated media,
block translation editing and localized public rendering
remain outside this task.

English content remains editable through the existing Page Editor.
The translation manager returns to the page list rather than
reusing potentially stale editor state.

## Verification

Run the translation utility tests, manager integration tests,
admin regression checks and browser acceptance scenarios.
