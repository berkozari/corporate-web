# ADR 0097 — Blog publication and bilingual revisions

## Status

Accepted for CORP-011.6; local runtime acceptance required.

## Decision

BlogPost, BlogPostTranslation, author, taxonomy and their associations remain mutable editorial sources. A post without a working revision is an implicit DRAFT (it may also have a live revision). Submission freezes a validated snapshot including English and Turkish fields, author identity, category/tag names/slugs/descriptions in both languages, featured flag, cover and author photo IDs. No account identifiers or credentials enter the content snapshot. Both documents must contain non-blank text; an active author and translations for every assigned taxonomy item are required. No locale fallback.

The SHA-256 token hashes a canonical serialization of the normalized, public-facing source; object keys are sorted and array order is preserved. Invalid source returns a non-submittable sentinel hash and readiness blockers (rather than recursively serializing invalid legacy JSON). Submit requires the observed source hash. Approve/publish require exact revision ID and version as well as an unchanged source. A changed source can only proceed via withdraw and fresh submission. Commands serialize on the post row and update it in a repeatable-read transaction; serialization conflicts are reported as HTTP 409, not automatically retried. A unique non-null (postId, workingSlot) pair prevents two active review revisions: slot 0 is active, and terminal revisions use their positive revision number. This avoids depending on nullable compound unique keys. Editorial field PATCH requests still use the existing independent-section semantics; workflow concurrency does not imply field-level optimistic locking for those requests.

Lifecycle: implicit DRAFT -> IN_REVIEW -> APPROVED -> PUBLISHED; IN_REVIEW/APPROVED -> WITHDRAWN (then new submission). A PUBLISHED revision remains historical after replacement/unpublish. Actor IDs are audit values (not foreign keys), state/version and publication/retirement timestamps record transitions; ADMIN-only permissions match existing policy and allow self-approval. No scheduling, preview tokens, restoration or automatic expiry/purge in this task.

BlogPublishedLocale is a live projection containing two rows per published post, both pointing to the same revision. Locale/slug is globally unique within the blog namespace. Both rows are replaced or removed together in the service transaction. A collision rolls back the entire operation. Consumers must only read the projection joined to the matching PUBLISHED, non-retired revision, validate the snapshot, and use the requested locale. Editorial data is never a public read source. Public blog/search routes and media byte delivery for blog posts remain later tasks (CORP-011.7–.9).

Every captured image is pinned with an independent revision media owner key inside the submission transaction. Pins survive editorial detach, withdrawal, republish and unpublish; this intentionally retains history at the cost of storage. Posts with any revision cannot be hard-deleted through the management API. Dedicated retention/restore tooling is out of scope; do not manually delete revision rows/pins in production. Database constraints cover ownership, locale, slug, working-slot and basic state/metadata integrity. Application transactions enforce cross-row bilingual completeness and permitted transitions; direct SQL writes bypass those application rules and are not a supported workflow.

The admin editor exposes an explicitly refreshed status, the frozen review content and 20 latest revision summaries; actions require saved sections and confirmation. No automatic retry on an uncertain mutation; reopen the editor and reload server status.

## Verification

Run isolated publication model smoke, contract tests, Admin integration tests and the real HTTP smoke via the package commands. The HTTP smoke verifies authorization, localized readiness, source/version fencing, snapshot isolation, pins, unique live slug rollback, concurrent submission, republish and unpublish. It uses metadata-only media fixtures; public byte delivery is not asserted here.
