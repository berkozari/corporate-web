# ADR 0061 — Admin page preview

- Status: Accepted
- Scope: CORP-007.9

## Decision

Use the existing authenticated page and block queries. Opening or refreshing the preview refetches saved data; failed requests do not display stale preview content. Preview is read-only, available to admins for draft and published pages, and unavailable during editing, pending deletion or a mutation. Render enabled blocks sorted by position without mutating the source array. Incomplete enabled blocks are flagged using the shared readiness check. Page title and legacy body are displayed as text. All nine schema-v1 block kinds are supported. Links show their destination but are inactive; no raw HTML rendering or navigation. Use container queries and width presets rather than an iframe.

Media requests are opt-in per image through the existing authenticated MEDIUM preview API; keys are scoped to the session and garbage-collected on unmount when unused. No public media URLs, no automatic fan-out, no automatic retry. Users may reload an expired or failed image. No new endpoints, migrations or dependencies.

## Consequences

The result is an admin content preview, not a pixel-perfect public-site renderer, actual device emulator, publication validation, or live unsaved preview. The page and block requests do not constitute an atomic database snapshot. Widths are maximums constrained by available admin layout. Public rendering and caching are separate concerns. Verify all nine block kinds, mobile/tablet/desktop layout, media loading and errors, disabled blocks, ordering, published access and edit/mutation locking in browser acceptance.
