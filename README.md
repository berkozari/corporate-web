# Corporate Web

A bilingual corporate website and headless content management system built as a TypeScript monorepo. The public website renders published content; the administration panel manages the editorial workflow and site operations.

## Features

- English and Turkish content, localized navigation, SEO metadata and sitemap.
- Dynamic page builder, translations, draft previews, review and approval, scheduled publishing and revision recovery.
- Media library with signed uploads, asynchronous image processing and reference-aware deletion.
- Services, projects, case studies, teams, FAQs, testimonials, clients, blog and ranked search.
- Contact and career workflows, private application documents and email outbox.
- Role-based authorization, session management, audit logging, consent-aware analytics and operational monitoring.

## Technology stack

| Application           | Technologies                                         |
| --------------------- | ---------------------------------------------------- |
| Public website        | Next.js, React, next-intl                            |
| Administration        | React, Vite, TanStack Query, Tailwind CSS, shadcn/ui |
| REST API              | Express, TypeScript, Prisma, PostgreSQL              |
| Background processing | Redis, BullMQ                                        |
| Shared contracts      | Zod, TypeScript                                      |
| Infrastructure        | Docker Compose, Nginx, S3-compatible storage         |

## Project structure

```text
apps/
  web/       Public website
  admin/     Administration panel
  api/       REST API and domain workers
  worker/    System background jobs
packages/    Shared contracts and tooling
deploy/      Production container configuration
docs/        Architecture and operational guides
scripts/     Development and operational utilities
```

## Getting started

Requires Node.js 24, pnpm 10.34.9 and Docker Compose v2. Follow the [local development guide](docs/local-development.md) to configure the environment, initialize PostgreSQL and storage, and create the first administrator securely.

| Service           | Local address                   |
| ----------------- | ------------------------------- |
| Public website    | http://localhost:3000/en        |
| Administration    | http://localhost:5173/login     |
| REST API          | http://127.0.0.1:4000/api/v1    |
| API documentation | http://127.0.0.1:4000/api-docs/ |
| Mailpit           | http://127.0.0.1:8025           |

## Documentation

- [System architecture](docs/system-architecture.md)
- [Database and ERD](docs/database/README.md) · [ERD](docs/database/erd.md)
- [REST API](docs/api/openapi-guide.md)
- [Architecture decisions](docs/architecture-decisions.md)
- [Local development](docs/local-development.md)
- [Production infrastructure](docs/production-infrastructure.md)
- [Container images](docs/production-image-artifacts.md)
- [Operations and recovery](docs/production-operations.md)
- [Demo walkthrough](docs/portfolio-demo.md)

The production configuration targets a single-host deployment with HTTPS and private storage. Live hosting requires separately provisioned infrastructure and operational acceptance.
