# ADR 0093 — Blog editorial management API

## Decision

Add separate ADMIN-only `/api/v1/admin/blog-posts` and `/api/v1/admin/blog-authors` resources. Reuse existing authentication, permission, Redis limiting, pagination, validation and media reference policies. Post list responses omit full JSON bodies; EN/TR title and slug search is editorial filtering, not public full-text search. Sort order has an ID tie-breaker. PATCH never applies create defaults. Only an active author can be assigned; deactivation preserves existing posts. Author profiles do not confer permissions. Author deletion is restricted while posts exist.

Turkish translations use a dedicated `translations/tr` resource. All writes are draft editorial data. Post cover and author photo use server-derived `blog:post:<id>:cover` and `blog:author:<id>:photo` owner keys. Only READY IMAGE assets are accepted. Content row and sorted media row locks protect atomic replacement; deleting a record detaches the reference without deleting the asset. Media metadata-only smoke fixtures do not expose binary data.

## Boundaries

No publication, public endpoints, taxonomy writes, embedded document media, or user-account provisioning in this task. Draft JSON is not render-safe; full Tiptap validation and sanitization are deferred to rich text policy. HTTP writes are bounded to depth 32 and 20,000 visited values, in addition to existing document byte and root-node limits. OpenAPI documents the draft envelope, not a complete editor schema. Post/author updates are serialized but not optimistic version checks; publishing lifecycle and conflict policy will be addressed before public exposure. Do not expose raw draft documents in public renderers.

## Verification

Run `pnpm blog:test:management` and `pnpm blog:smoke:management` on the local development stack. The latter uses the existing local-only HTTP smoke runner, independent rate-limit budget, unique fixtures, and scoped cleanup. Regenerate OpenAPI with `pnpm docs:generate` and verify with `pnpm docs:check`.
