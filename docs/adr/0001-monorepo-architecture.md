# ADR-0001: Monorepo Architecture

## Status

Accepted

## Context

The corporate-web project consists of a public corporate website, an administration panel, a backend REST API and a background worker.

These applications require shared contracts, consistent development standards and coordinated dependency management.

## Decision

The project will use a pnpm workspace-based monorepo.

The repository will contain four applications:

- `apps/web`: Next.js public website.
- `apps/admin`: React administration panel.
- `apps/api`: Node.js and Express REST API.
- `apps/worker`: Background job processing.

Shared packages will include:

- `packages/contracts`
- `packages/typescript-config`
- `packages/eslint-config`

The backend will follow a modular monolith architecture with explicit domain and layer boundaries.

Frontend applications will access business data through the backend API rather than connecting directly to the database.

## Alternatives Considered

- Independent repositories for each application.
- Microservice-based backend architecture.
- A single Next.js application containing all business logic.

## Consequences

### Positive

- Centralized dependency management.
- Shared TypeScript contracts.
- Consistent code quality standards.
- Simplified cross-application development.
- Coordinated CI workflows.

### Negative

- Workspace configuration requires additional maintenance.
- Application boundaries must be explicitly enforced.
- Shared package changes may affect multiple applications.

## Implementation

Workspace dependencies will use the `workspace:*` protocol.

Each application will maintain its own package manifest and application-specific configuration.

The root workspace will provide shared development and verification commands.
