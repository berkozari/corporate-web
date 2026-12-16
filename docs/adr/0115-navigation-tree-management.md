# ADR-0115: Navigation Tree Management

## Status

Proposed (API and UI integration pending)

## Decision

Use a complete flat menu snapshot as the editing command. The order of items in the input defines relative sibling order. IDs are stable UUIDs; parent references must resolve within the snapshot. Enforce a maximum depth of three and a maximum of 100 items, unique IDs, supported target shapes and safe external URLs. English labels are authoritative and Turkish labels optional during editing. Use a fixed route-key allowlist, not arbitrary internal paths.

Use a single Prisma transaction for compare-and-swap of the menu version and all tree mutations. Detach parent links inside the transaction before deleting obsolete rows, create or update all nodes, then restore validated parent links and synchronize translations. Existing IDs retain their creation timestamps. Every writer must use the same menu version protocol. Do not use raw writes to menu items outside the repository.

## Boundaries

ADMIN-only HTTP routes, OpenAPI, UI, public resolution and caching are separate integration work. CMS page references are checked for existence on write; published status and localized route visibility must be enforced at public resolution time. This change does not expose any public endpoint or modify existing public navigation. External URLs are rendered as links only, never fetched by this module.
