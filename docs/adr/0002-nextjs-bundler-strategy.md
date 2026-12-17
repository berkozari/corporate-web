# ADR-0002: Next.js Bundler Strategy

## Status

Accepted — Temporary

## Context

The Next.js public website encountered a CSS module resolution error when building with Turbopack in the pnpm monorepo.

The affected dependency was `tw-animate-css`, used by shadcn/ui.

A comparative production build using Webpack completed successfully.

## Decision

Use Webpack for Next.js development and production builds.

## Rationale

- Successful production compilation.
- Compatibility with the current workspace dependency structure.
- Consistent development and production bundler configuration.
- Avoid unnecessary dependency and framework downgrades.

## Consequences

- Turbopack-specific performance improvements will not be available.
- Existing Next.js rendering and SEO capabilities remain available.
- The underlying Turbopack resolution issue remains unresolved.

## Review

Reevaluate Turbopack compatibility during security and performance — Security & Performance.
