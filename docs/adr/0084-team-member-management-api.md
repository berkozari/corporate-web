# ADR 0084 — Team member management API

## Status

Accepted for CORP-010.4.

## Decision

Use the existing TeamMember and TeamMemberTranslation models. A member has a shared name, English role and biography, and optional Turkish role and biography. Duplicate names are permitted; UUID is the identity. No slug, unique name constraint, new migration or new dependency.

- Eleven ADMIN-only routes under `/api/v1/admin/team-members` follow the Service API conventions. Permissions are `team-members:read`, `team-members:create`, `team-members:update`, and `team-members:delete`. Dedicated read/write Redis scopes preserve default-deny access.
- List/count use RepeatableRead, bounded pagination and deterministic ID tie-breaker; search covers the shared name and English/Turkish role, not biography. List responses omit biography. PATCH preserves omitted fields. TR PUT replaces role and biography and rejects name changes.
- One profile photo uses `corporate:team-member:<id>:photo` and the `photoMediaId` field (UUID v4 or null). Use existing READY IMAGE checks, row locks and media reference helpers. Replacement and deletion are atomic; deleting a member never deletes the underlying asset.
- No optimistic version field: ordinary editorial writes serialize but last successful write wins. Visibility and featured flags are editorial only; no public API or revision publication until CORP-010.9.

## Verification

Run `pnpm corporate:test:team-members` and `pnpm corporate:smoke:team-members`, regenerate OpenAPI and run previous corporate content and publishing regressions. Stop application and worker processes before local smoke tests. Tests use isolated rate-limit keys and fixture cleanup, never database reset or Redis flush.
