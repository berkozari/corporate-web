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

## Corporate content management

The Admin Panel manages services, portfolio projects, case studies, team members,
FAQs, testimonials and clients. Visible records can be imported as independent
bilingual snapshots into the existing Page Revision workflow. Public pages do
not read draft corporate tables directly.

See [CORP-010 — Corporate Content Modules](docs/milestones/CORP-010.md) for
architecture, local verification, CI and current media-rendering boundaries.

## Blog and content discovery

Manage bilingual blog posts, authors, categories and tags in the Admin Panel.
Published revision snapshots power public blog pages, related articles and
PostgreSQL full-text search. Run `pnpm blog:verify` for the local runtime suite.

See [CORP-011 — Blog & Content Discovery](docs/milestones/CORP-011.md) for
verification, performance diagnostics and architectural boundaries.
