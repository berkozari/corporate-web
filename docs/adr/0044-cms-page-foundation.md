# ADR-0044: CMS page foundation

## Status

Accepted

## Decision

- `Page` is a stable UUID identity with a unique, lowercase ASCII single-segment slug (150 characters maximum). The database enforces canonical syntax and uniqueness. Reserved routes, normalization and redirect policy are deferred to slug management; a valid slug is not necessarily an available route.
- Title is required (255 characters); body is plain text with a 100,000-character database limit, not trusted HTML. Empty draft bodies are allowed. SEO title and description are optional storage fields (255/500 characters), not SEO ranking guarantees.
- DRAFT is the default. PUBLISHED requires a publication timestamp; DRAFT requires null. Publish/unpublish must change both fields atomically. The timestamp is the current publication time, not a historical log. Public reads must filter PUBLISHED in their own service. No public route is introduced here.
- Creator and last editor use nullable foreign keys with ON DELETE SET NULL. These fields are provenance, not an audit log or authorization mechanism.
- Database checks are installed through additive SQL migration. No seed page, existing migration edits, data reset, permissions, routes or public serving are introduced.
- Locale-specific translations and slug namespace changes are deferred to localization; revisions and editorial workflow to revision publishing; structured blocks to page builder.
- Media picker and reference linkage are deferred to page media reference integration. Content writes must use the media reference transaction helpers; UUID selection alone does not establish a reference. Never persist a presigned URL as content.

## Verification

`pnpm db:smoke:page-models` deploys the full migration chain to a random isolated local PostgreSQL database and verifies constraints. Only its own database is dropped. Workspace tests and Prisma migration diff remain mandatory. This does not verify API authorization or public rendering.
