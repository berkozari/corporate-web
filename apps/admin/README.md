# Corporate Web Admin

React and TypeScript administration application for the Corporate Web CMS.

## Technology Stack

- React and TypeScript
- Vite
- Tailwind CSS and shadcn/ui
- React Router
- TanStack Query
- Axios
- React Hook Form and Zod

## Development

Run commands from the repository root.

- pnpm --filter @corporate-web/admin dev
- pnpm --filter @corporate-web/admin typecheck
- pnpm --filter @corporate-web/admin lint
- pnpm --filter @corporate-web/admin build
- pnpm verify:admin-architecture

The development server uses port 5173.
The production preview uses port 4173.

## Architecture

The admin application follows a feature-based architecture.

| Directory         | Responsibility                         |
| ----------------- | -------------------------------------- |
| app/providers     | Application provider composition       |
| app/router        | Route definitions and error boundaries |
| pages             | Route-level screens                    |
| features          | Domain-specific frontend logic         |
| components/ui     | UI primitives                          |
| components/layout | Layout components                      |
| components/shared | Reusable domain-independent components |
| layout            | Page layouts                           |
| services/api      | HTTP transport infrastructure          |
| lib               | Shared infrastructure and utilities    |
| stores            | Global client state                    |
| config            | Public environment configuration       |

Directories are introduced when required by an implemented feature.

## State Management

TanStack Query owns server state.

Authentication and necessary shared client state will be introduced
through Zustand during CORP-004.

Component-local state remains in React components.

## Security Boundaries

- Never import server implementation modules into the admin application.
- Never expose database credentials or signing secrets to Vite.
- Access tokens must remain in memory.
- Refresh credentials must remain in backend-managed HttpOnly cookies.
- Frontend authorization is a user experience concern.
- The API remains the authoritative security boundary.

Authentication integration and protected routes are introduced in
subsequent CORP-004 tasks.

## Error Handling

The router provides separate pages for unknown routes and unexpected
route errors. Raw exception details are not rendered to users.

## Architecture Decisions

See ../../docs/adr/0025-admin-application-architecture.md.
