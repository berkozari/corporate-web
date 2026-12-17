# ADR 0083 — Project and case study management API

## Status

Accepted; runtime acceptance pending.

## Context and decision

Project is the portfolio content model, not a separate Portfolio table. Project has an optional Client foreign key; CaseStudy has a required unique Project foreign key. Keep the corporate content foundation schema, EN authoritative data, TR translations, and service-management REST patterns. No new migration or dependencies. Both modules are editorial only; visibility and featured flags are not publication status. No public route is introduced.

- `/api/v1/admin/projects` and `/api/v1/admin/case-studies`: 11 operations each (CRUD, translation list/detail/upsert/delete, cover read/update).
- Module-specific read/create/update/delete permissions are granted only to ADMIN; existing authenticated session and rate-limit helpers apply. Read/write budgets are 600/300 and 60/30 per IP/user respectively, separately per module.
- Lists are bounded, search EN/TR title and slug, support visibility/featured flags and deterministic sort with ID tie-breaker; list/count use RepeatableRead. Project filters by clientId; case study filters by projectId. Large body or problem/solution/outcome fields are excluded from lists.
- PATCH preserves omitted fields. Project clientId may be null or a valid existing client ID. PostgreSQL FK violations map to PROJECT_RELATION_CONFLICT (409), including deletion of a project referenced by a case study. Client API/lookup is deferred to FAQ, testimonial and client management.
- Case study creation locks the parent project row, validates existence (404), and checks uniqueness (409 CASE_STUDY_PROJECT_CONFLICT); the database unique constraint remains authoritative. projectId is immutable via PATCH. A slug collision is 409. No cascade deletion of a case study from a project.
- Cover images use `corporate:project:<id>:cover` and `corporate:case-study:<id>:cover`. Only READY IMAGE assets are allowed. Content mutations serialize via row locks, cover replacement locks old/new assets in sorted order, and attachment uses the existing media reference helper. Failed deletion/replacement rolls back reference changes. No asset is deleted by content removal.
- TR upsert is replacement, not partial update. EN remains on the main model. IDs, field bounds, and locale are validated via contracts.

## Verification

Run `pnpm corporate:test:projects`, `pnpm corporate:smoke:projects`, `pnpm corporate:smoke:case-studies`, plus service and existing publishing regressions. Use local PostgreSQL/Redis and stop application/worker processes. HTTP smoke checks include a concurrent case study create for a single parent, invalid client/parent, relation filtering, restricted deletion rollback, localization, media protection and authorization. Regenerate and check OpenAPI. Clean up only fixture-owned records; no global Redis flush or database reset.

## Consequences and limits

No optimistic version field: last successful write wins for ordinary editorial PATCH. No publication snapshot integration until corporate publication. Only one cover per item; gallery, taxonomy, and case study reassignment are outside this task. Existing Service code is left unchanged to minimize regression risk. The common conventions may be refactored after the remaining domain APIs are established.
