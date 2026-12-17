# ADR 0092 — Blog content foundation

Status: Accepted; local runtime validation pending.

## Decision

Add nine editorial tables: blog posts, post translations, authors, categories, category translations, tags, tag translations, and two explicit many-to-many join tables. English content lives in base rows; Turkish is the only translation locale. Slugs are unique within each entity and locale, not across modules. Public routing and reserved slugs will be defined before public exposure.

A post requires an author profile. Profiles may be independent of login accounts; an optional unique user link is cleared on account deletion, and never grants permissions. A referenced author cannot be deleted. Category/tag deletion is restricted while assigned; deleting a post cascades its translations and joins, never its taxonomy or author. Taxonomy translation rows cascade when their owner is deleted. Composite keys prevent duplicate assignments; reverse indexes support taxonomy filtering.

The body is an untrusted JSONB document envelope (`type: doc`, array `content`), defaulting to an empty draft. The API contract bounds encoded size (200,000 bytes), top-level nodes and rejects NUL-containing documents; the database independently checks envelope and a 512 KiB serialized size ceiling. These checks are not HTML sanitization or a Tiptap node/mark allowlist. rich text policy must implement safe validation and rendering before public exposure. Excerpt and optional localized SEO fields are stored separately.

No public visibility or publishing status is introduced in this foundation. `isFeatured` is an editorial preference only. blog publication must design immutable published blog snapshots, locale readiness, author/taxonomy snapshots, revision media pinning, slug conflict policy and publication transitions. Existing PageRevision remains page-specific. Search indexes are deferred to PostgreSQL search, and must index published projections rather than editable drafts. Media association will use existing MediaReference machinery in API/editor tasks; no direct storage keys are exposed.

## Verification

Run `pnpm db:smoke:blog-models` before deployment; it replays all migrations through the blog foundation in a random isolated local schema, tests constraints, and removes only that schema. Then validate, deploy, generate Prisma client, check schema diff, run `pnpm blog:test:contracts` and existing regression commands. No reset or Redis flush. No production route, new dependency or CI job in this task.
