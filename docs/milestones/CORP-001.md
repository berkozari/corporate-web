# CORP-001 — Project Foundation

## Status

Local validation completed.
Remote CI validation and merge pending.

## Objective

Establish a maintainable, reproducible and extensible
foundation for the corporate website and custom
headless CMS platform.

## Scope

| Task        | Description                              |
| ----------- | ---------------------------------------- |
| CORP-001.1  | Project Initialization & Git Repository  |
| CORP-001.2  | pnpm Workspace & Monorepo Configuration  |
| CORP-001.3  | Next.js Public Website Setup             |
| CORP-001.4  | React Admin Panel Setup                  |
| CORP-001.5  | Node.js Express API Setup                |
| CORP-001.6  | Background Worker & Shared Contracts     |
| CORP-001.7  | Docker Infrastructure                    |
| CORP-001.8  | TypeScript, ESLint, Prettier & Git Hooks |
| CORP-001.9  | GitHub Actions CI & Smoke Tests          |
| CORP-001.10 | Final Regression & Milestone Closure     |

## Architecture

The project follows a monorepo architecture with
separate applications and reusable shared packages.

### Applications

| Application       | Technology                   | Directory   |
| ----------------- | ---------------------------- | ----------- |
| Public Website    | Next.js, React, TypeScript   | apps/web    |
| Admin Panel       | React, Vite, TypeScript      | apps/admin  |
| REST API          | Node.js, Express, TypeScript | apps/api    |
| Background Worker | Node.js, BullMQ, TypeScript  | apps/worker |

### Shared Packages

| Package                    | Responsibility                 |
| -------------------------- | ------------------------------ |
| packages/contracts         | Shared schemas and contracts   |
| packages/typescript-config | Shared compiler configurations |
| packages/eslint-config     | Shared linting configurations  |

## Local Infrastructure

| Service         | Technology | Host Port |
| --------------- | ---------- | --------- |
| Public Website  | Next.js    | 3000      |
| Admin Panel     | Vite       | 5173      |
| REST API        | Express    | 4000      |
| Database        | PostgreSQL | 5435      |
| Cache and Queue | Redis      | 6382      |
| Object Storage  | SeaweedFS  | 9004      |
| SMTP            | Mailpit    | 1025      |
| Email Dashboard | Mailpit    | 8025      |

## Engineering Standards

- Node.js 24.
- pnpm 10 workspace.
- Centralized dependency catalogs.
- Single workspace lockfile.
- Strict TypeScript configurations.
- Native ESM backend applications.
- Layer-based API architecture.
- Feature-based frontend architecture.
- ESLint and Prettier.
- Husky and lint-staged.
- Conventional Commits and Commitlint.
- Milestone-based feature branches.

## Backend Foundation

- Express application and server separation.
- Environment validation with Zod.
- Standardized API response contracts.
- Centralized error handling.
- Structured logging with Pino.
- Request ID generation.
- Helmet security headers.
- CORS allowlist.
- Health and liveness endpoints.
- Graceful shutdown infrastructure.

## Worker Foundation

- BullMQ background job processing.
- Explicit ioredis connection management.
- Versioned job contracts.
- Job payload validation.
- Processor registry.
- Retry configuration.
- Worker lifecycle management.
- Runtime queue smoke testing.

## Continuous Integration

The GitHub Actions workflow contains the following jobs:

1. Static Validation.
2. Application Tests.
3. Production Build.
4. Runtime Smoke.
5. CI Quality Gate.

The pipeline uses frozen lockfile installation,
pnpm store caching, restricted repository permissions,
job timeouts and workflow concurrency controls.

Build outputs and runtime diagnostics are retained
for seven days.

## Validation Baseline

| Validation                    | Result     |
| ----------------------------- | ---------- |
| API tests                     | 34/34 PASS |
| Shared Contracts tests        | 14/14 PASS |
| Worker unit tests             | 12/12 PASS |
| Infrastructure checks         | 12/12 PASS |
| HTTP smoke tests              | 11/11 PASS |
| Gitignore checks              | 17/17 PASS |
| Architecture decision records | 6/6 PASS   |

These results represent the reported local validation
baseline during the foundation milestone.

## Final Acceptance Criteria

- [x] Monorepo infrastructure established.
- [x] Public website foundation established.
- [x] Admin panel foundation established.
- [x] REST API foundation established.
- [x] Background worker foundation established.
- [x] Shared contracts established.
- [x] Docker infrastructure verified.
- [x] Code quality configurations established.
- [x] Continuous integration workflow configured.
- [x] Architecture decisions documented.
- [ ] Final local regression confirmed.
- [ ] Final runtime smoke tests confirmed.
- [ ] Milestone commit created.
- [ ] Remote GitHub Actions quality gate passed.
- [ ] Pull request merged into main.
- [ ] Main branch CI verified.

## Architecture Decision Records

| ADR      | Decision                         |
| -------- | -------------------------------- |
| ADR-0001 | Monorepo Architecture            |
| ADR-0002 | Next.js Bundler Strategy         |
| ADR-0003 | Local Development Infrastructure |
| ADR-0004 | Object Storage Provider          |
| ADR-0005 | Code Quality Standards           |
| ADR-0006 | Continuous Integration Strategy  |

## Technical Limitations and Deferred Work

- Turbopack compatibility investigation.
- Prisma database integration.
- Database migrations and seed infrastructure.
- Authentication and authorization.
- Authenticated S3 object operations.
- Content management functionality.
- Production deployment packaging.
- Immutable GitHub Actions reference pinning.
- Comprehensive dependency security scanning.

These items are intentionally deferred to subsequent
milestones.

## Next Milestone

CORP-002 — Database & API Foundation.

The next milestone introduces database connectivity,
Prisma, migrations, repository and service standards,
API documentation and database readiness checks.
