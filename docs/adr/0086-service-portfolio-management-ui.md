# ADR 0086: Service and portfolio management UI

## Status

Accepted, subject to local acceptance.

## Context

Service management and FAQ, testimonial and client management added admin-only corporate content APIs. Services, projects and case studies share editorial fields, localized content and cover media. The existing Admin app uses session-scoped TanStack Query keys, authenticated requests, route guards, and a READY/IMAGE MediaPicker.

## Decision

- Add `/services`, `/projects`, and `/case-studies` to the authenticated Admin layout and navigation. Use explicit domain permissions with ADMIN-only default-deny policy. Backend authorization remains authoritative.
- Use one shared corporate content library and editor for these three title/slug models, with per-module shared Zod contracts for API inputs and outputs. List views support bounded search, pagination, ordering, visibility, featured and applicable relation filters.
- Create the English record first. English content and editorial fields, Turkish translation, and cover media are independently saved via the corresponding REST endpoints. Do not present these separate requests as an atomic multi-section save. PATCH sends only changed fields, not untouched values. PUT replaces Turkish content. Cover selection uses the existing MediaPicker and validated thumbnail service; no upload or delete of media assets is introduced.
- Project client selection is optional and removable. Case study project selection is required on creation and read-only afterward. Related records use paginated, searchable admin endpoints. The backend remains responsible for relationship and uniqueness conflicts. Duplicate project case studies are rejected by the API.
- Disable concurrent editor writes, preserve local changes when a request is rejected, and stop further writes when an outcome cannot be confirmed; return to the list and verify the saved state before retrying. Confirm destructive actions. Guard route changes, back-to-list and browser unload when there are unsaved edits or an in-flight request. Route/session changes discard local editor state; session-scoped query keys and the authenticated request boundary prevent cross-session cache reuse.
- Read the existing detail, translation list and media record before opening the editor. These are independent reads, not a database snapshot. Invalidate the corporate content query namespace after a mutation without automatically reinitializing the editor. The API does not yet expose optimistic version checks; concurrent writes to the same field are last-writer-wins. Visibility and featured are editorial preferences only, not publication. No new public routes, dependencies, schema migrations or OpenAPI changes are introduced.

## Verification

Run `pnpm corporate:test:portfolio-ui`, the complete Admin test suite, Admin typecheck/lint/build, existing API smoke tests and the publishing/localization regressions. Manually verify all three lists and editors, translation CRUD, media replacement/removal, relation choice and detach, duplicate case-study conflict, referenced-project deletion conflict, navigation guards, and role/session changes. Client creation UI belongs to reference content editor; until then use a disposable Client fixture through the existing admin API or an existing test client. Use only disposable records for deletion tests. Browser acceptance remains manual, not an automated browser E2E claim.
