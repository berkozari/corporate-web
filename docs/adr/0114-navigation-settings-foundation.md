# ADR-0114: Navigation and Site Settings Foundation

## Status

Accepted

## Context

Navigation and site configuration needs localized menus, nested menu items and managed public site configuration. The existing SystemSetting, Page, PageTranslation, MediaAsset and MediaReference models already provide foundational capabilities.

## Decision

- Add Menu, MenuItem and MenuItemTranslation as additive models.
- Reserve one menu per HEADER, FOOTER and UTILITY location. Menus are disabled by default.
- Store the English label on MenuItem and the Turkish label in MenuItemTranslation. Missing translations must not be silently substituted in public navigation.
- Represent CMS targets by Page ID, application targets by a route key, external targets by an absolute HTTP(S) URL, and non-link groups by GROUP.
- Enforce target column combinations, nonnegative positions, direct self-parent prevention and same-menu parent integrity in PostgreSQL.
- Restrict deletion of referenced pages, menus with items, and parents with children. Delete menu trees explicitly from the leaves or reparent items transactionally. Cascade item translation deletion.
- Use the Menu version as the aggregate optimistic concurrency token. Every future menu or item mutation must advance it transactionally.
- Order siblings by position and ID. The database index supports ordering; gap-free, unique sibling positions and indirect cycle detection are future service invariants enforced under a menu-level transaction lock.
- Reuse SystemSetting for a typed, allowlisted site namespace instead of introducing a second generic settings table. Do not change existing keys or seed values in this foundation.
- Use MediaAsset and MediaReference for future branding references. JSON asset IDs alone must not be treated as deletion protection.

## Security and Publication Boundaries

The SQL target checks are basic structural constraints, not complete URL sanitization. The future management API must validate canonical URLs, reject credentials and unsafe schemes, validate route keys against an explicit allowlist, enforce depth and item count limits, and authorize mutations. Public rendering must resolve the requested locale and publication state from the current Page data, omit disabled or unresolved targets, and avoid exposing private settings. No public endpoint, cache invalidation, cookie consent mechanism or branding behavior is introduced by this migration.

Menu configuration is not a replacement for the existing page revision workflow. The API will define the atomic visibility semantics before public integration.

## Verification

Run the local navigation model smoke against a disposable development or test database with at least two unused menu locations. The smoke uses a single transaction and always rolls back its synthetic fixtures. It verifies PostgreSQL constraints and existing settings persistence without modifying real rows. Prisma schema validation, client generation and schema drift checks remain mandatory. SQL CHECK constraints must be preserved when editing later migrations.
