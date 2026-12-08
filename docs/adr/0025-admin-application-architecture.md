# ADR-0025: Admin Application Architecture

## Status

Accepted

## Context

The CMS administration application requires a maintainable frontend
architecture that integrates with the existing authentication,
authorization, and API contract infrastructure.

## Decision

- Retain the existing React, TypeScript, and Vite application.
- Keep main.tsx as the application entry point.
- Compose application providers under app/providers.
- Define routes and route error boundaries under app/router.
- Keep route-level screens in pages.
- Organize domain logic into feature modules.
- Keep shadcn/ui components separate from domain logic.
- Use TanStack Query for remote server state.
- Introduce Zustand for shared client authentication state.
- Use Axios behind a centralized HTTP transport layer.
- Consume shared API contracts through the workspace contracts package.
- Do not import backend implementation modules into browser code.
- Use generic error fallbacks without exposing raw exception details.
- Introduce directories only when they have an implemented responsibility.

## Security

Access tokens remain in memory. Refresh credentials remain in
backend-managed HttpOnly cookies. Browser configuration contains
public values only.

Frontend route guards do not replace server-side authorization.
Authentication and cross-tab refresh coordination will be implemented
in subsequent tasks.

## Consequences

The existing provider, router, layout, and dashboard foundations
remain reusable. Domain features can evolve independently without
duplicating application infrastructure.

Browser security and deployment behavior require additional integration
tests and are not established by this architecture decision alone.
