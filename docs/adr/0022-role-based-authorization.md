# ADR-0022: Role-Based Authorization

## Status

Accepted

## Decision

Use explicit, default-deny server-side permissions resolved from the current
role of the active authenticated database user. No role receives wildcard
permissions. Empty permission requirements, unknown roles and unknown
permissions are denied. Multiple required permissions use AND semantics.

Only ADMIN may read, create, update or delete system settings. EDITOR and
AUTHOR are denied. Add content and ownership permissions with their actual
resources in later milestones. Authentication failures return 401;
authenticated callers without permission receive 403.

## System Settings API

Expose the existing SystemSetting service at /api/v1/admin/settings, with
pagination and key-based reads and mutations. Validate inputs using existing
strict Zod schemas. Do not accept isPublic, role or other unlisted fields.
New settings remain private. Settings are not a secret store; do not persist
credentials or signing keys there. Public settings endpoints and setting-specific
business rules are deferred to the settings milestone.

These routes accept bearer authentication only, do not use ambient cookies
as credentials and never change cookies. Cookie-authenticated auth endpoints
continue to require CSRF protection. Mutations require a separate Redis IP
limit of 60 per 900 seconds; fail closed if the limiter is unavailable.
Use no-store for authenticated responses.

## Boundaries

Role changes and revocation take effect on subsequent authenticated requests;
requests already authorized can finish. Resource ownership is not implied by
role permissions. Settings CRUD is generic and intended for trusted admins;
key-specific restrictions and audit history remain future work. Tests must
run on a disposable or local development database, never production.
