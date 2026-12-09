# ADR 0068 — Page builder content localization

## Status

Accepted for CORP-008.7.

## Decision

- Share block identity, type, schema version, ordering and visibility.
- Keep default English content in PageBlock.
- Store Turkish content in PageBlockTranslation.
- Reuse the complete shared block content registry for validation.
- Require the translated type and version to match the parent block.
- Permit translation writes only on draft pages.
- Acquire parent page locks before mutation.
- Maintain independent media owner keys per translated block.
- Lock all media assets in UUID order before detaching references.
- Remove translated references when a parent block or page is deleted.
- Preserve translations when only default block content changes.
- Preserve block translations when page-level translation is deleted.
- Reuse existing block configuration forms and media selection.
- Allow explicit copying of original content, never implicit fallback.
- Allow initial unchanged content to be saved as a new translation.
- Preview stored Turkish content only, flag missing enabled blocks.
- Scope admin queries by session and page identity.

## Deferred

Public URL resolution, automatic language fallback and publication
completeness are not implemented in this task.

Copied or structurally valid content is not proof of linguistic
translation quality.

Concurrent editorial overwrite detection remains deferred.
