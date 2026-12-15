# ADR 0098 — PostgreSQL content search foundation

Status: Accepted (CORP-011.7; local database verification pending)

## Context and decision

Discovery should follow the existing publication boundary, not the mutable blog editorial tables. Use PostgreSQL 17 native FTS (explicit `pg_catalog.english` and `pg_catalog.turkish` configurations), SQL expression GIN indexes, and a bounded internal candidate repository. No external search service, extra tables, queue, trigger, or asynchronous indexing job is needed. Prisma does not model function-based indexes; the SQL migration owns the functions/indexes, and the existing Prisma drift check plus a separate index-inventory smoke test must pass.

## Sources and visibility

- Blog: index only unretired PUBLISHED revisions; require both live locale projections to point to the same revision with matching slugs and timestamps. Match snapshot title (A), excerpt/author/taxonomy names (B), body text nodes (C). Do not index link URLs, internal IDs, JSON keys, SEO fields, or mutable source records. Revalidate the complete snapshot and canonical hash before returning a match.
- CMS: match title and body of the requested locale in the public page projection, or text fields of an enabled v1 block in that locale. Apply the existing `resolvePublicVariant` guard (strict locale, complete enabled blocks, valid slug and content) in the same Repeatable Read transaction. Corporate content is discoverable through published page blocks, never directly from editable corporate tables.
- Page translation and block expression indexes may physically contain draft data; their SQL candidates always join/filter through published pages and enabled blocks. They are not a separate public read model. The database role is not exposed to site visitors.
- No locale fallback. A blog author name is shared between locales. Plain-text query parsing (`plainto_tsquery`); empty queries after stopword removal match nothing. Bound query input and use parameterized SQL; do not expose raw SQL or `to_tsquery` operators.
- Publish, replacement and unpublish are visible to a new search after the transaction commits. An already-started repeatable-read search may still see its original snapshot.

## Indexing scope and limitations

Six GIN expression indexes cover pages, blocks and blog revisions for EN/TR. Weighted vectors are available for later ranking, but this task does not implement ranking, public routes, snippets, counts, type filters or pagination. The internal function returns at most 50 candidates through the repository (SQL hard ceiling 100), ordered deterministically by kind and ID. Invalid candidates are discarded after lookup; a full window may contain fewer than 50 valid matches. Page matching is per page title/body or per individual block; a multiword query split across different fragments need not match. Relevance, full result windows and performance plans will be revisited in CORP-011.8 and .10. No substring, accent-insensitive or typo-tolerant search is promised. Fixed dictionaries and expression implementations are versioned with migrations; changes to dictionary or vector function semantics require rebuilding dependent indexes.

Index creation in this development migration uses ordinary transactional CREATE INDEX (not CONCURRENTLY), which may block writers. Schedule production deployment appropriately and benchmark index costs in .10. Do not edit an applied migration.

## Verification

- `pnpm db:smoke:content-search-models`: isolated local PostgreSQL schema migration replay, GIN inventory, language-specific stemming, locale isolation, publication visibility, snapshot text extraction, query safety and rollback.
- `pnpm search:test:contracts`: strict input validation.
- `pnpm search:smoke:repository`: live local fixture lifecycle through the real BlogPublicationService and public page guard. Cleans only fixture records.

References: PostgreSQL 17 documentation, Text Search Tables and Indexes / Controlling Text Search; Prisma ORM v7 documentation, Indexes (function-based index limitations).
