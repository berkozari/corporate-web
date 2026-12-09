## Architecture

The project uses a pnpm workspace-based monorepo
and a modular monolith backend architecture.

| Workspace                  | Responsibility              |
| -------------------------- | --------------------------- |
| apps/web                   | Public website              |
| apps/admin                 | Administration panel        |
| apps/api                   | REST API and business logic |
| apps/worker                | Background job processing   |
| packages/contracts         | Shared API contracts        |
| packages/typescript-config | TypeScript configuration    |
| packages/eslint-config     | ESLint configuration        |

## Requirements

- Node.js 24
- pnpm 10
- Git
- Docker
- Docker Compose v2

## Workspace Setup

Install workspace dependencies:

    pnpm install

Application-specific development instructions
will be added as the infrastructure is completed.

## Localization

The public website supports English and Turkish content,
localized URLs, SEO metadata and multilingual publication
validation.

See [CORP-008 — Localization & Internationalization](docs/milestones/CORP-008.md)
for architecture decisions and verification commands.
