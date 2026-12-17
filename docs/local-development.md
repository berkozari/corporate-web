# Local development

## Prerequisites

Use Node.js 24 (the project build image uses 24.22.3) and pnpm 10.34.9. Install Docker Desktop or a local Docker Engine with Compose v2. Use a local Docker context. Commands below run at the repository root and assume a fresh checkout, with no personal or production data. Do not overwrite existing environment files or reset volumes.

```sh
node --version
pnpm --version
docker context show
docker compose version
pnpm install --frozen-lockfile --strict-peer-dependencies
```

## Environment and infrastructure

Create missing files only; review existing files rather than replacing them. The example values are local fixtures, not production credentials.

```sh
umask 077
for dir in . apps/api apps/admin apps/worker; do
  if [ ! -e "$dir/.env" ]; then
    cp "$dir/.env.example" "$dir/.env"
    chmod 600 "$dir/.env"
  fi
done
node scripts/prepare-auth-env.mjs
pnpm infra:config
pnpm infra:up
pnpm infra:verify
```

The auth helper generates two independent signing keys without printing their values. Check that API credentials match the local Compose PostgreSQL and S3 settings. Do not set a shell `DATABASE_URL` pointing at a different environment. Check the target before migrations or seed.

Create `apps/web/.env.local` if absent (keep existing settings intact):

```dotenv
CMS_API_ORIGIN=http://127.0.0.1:4000
SITE_ORIGIN=http://localhost:3000
SITE_INDEXING_ENABLED=false
PUBLIC_SUBMISSIONS_ENABLED=false
```

The Next.js server reads these origins; no credentials should use a `NEXT_PUBLIC_` variable. For contact/career or email workflows, follow [the contact/career retention decision](adr/0111-contact-career-data-retention.md), [email delivery](adr/0108-email-delivery-foundation.md) and the relevant [ADRs](architecture-decisions.md). Public submissions require configured notices and API origin; the default is disabled.

| Local infrastructure | Loopback port |
| -------------------- | ------------: |
| PostgreSQL           |          5435 |
| Redis                |          6382 |
| SeaweedFS S3         |          9004 |
| Mailpit SMTP         |          1025 |
| Mailpit UI           |          8025 |

## Initialize a fresh local database and bucket

Only use the disposable local development database and bucket configured by the examples. Do not execute this block against production or a shared environment.

```sh
pnpm db:env:verify
pnpm build:contracts
pnpm db:generate
pnpm db:migrate:deploy
pnpm db:migrate:status
pnpm db:seed
pnpm storage:init
pnpm storage:cors:admin
```

The seed creates system settings without replacing existing values. Storage CORS is local-only and refuses an incompatible existing policy. See [database](database/README.md) and [ADR-0037](adr/0037-media-presigned-upload.md).

Create the initial administrator once. The following example uses a Bash subshell, so it also works from macOS zsh. Choose a unique password (10–128 Unicode code points) and enter it without echo; use only a local demo address. The bootstrap reads exact password bytes from stdin, not command arguments.

```bash
bash -c 'read -r -s -p "Local admin password: " pw || exit 1; printf "\n" >&2; printf "%s" "$pw" | pnpm auth:bootstrap admin@example.invalid "Local Admin"'
```

Repeat bootstrap does not reset existing credentials. There is no public registration.

## Start applications

Run in separate terminals from the repository root:

| Command                  | Purpose                                      |
| ------------------------ | -------------------------------------------- |
| `pnpm dev:api`           | Express API, port 4000                       |
| `pnpm dev:admin`         | Admin, port 5173, same-origin Vite API proxy |
| `pnpm dev:web`           | Public Next.js, port 3000                    |
| `pnpm dev:worker`        | System queue processor                       |
| `pnpm worker:media`      | Media processing and reconciliation          |
| `pnpm publishing:worker` | Scheduled publication/outbox processing      |

Use `pnpm email:worker` only if you intentionally configured the local email/outbox policies. It is not necessary for the basic demo.

Open the public [English](http://localhost:3000/en) and [Turkish](http://localhost:3000/tr) pages and [admin login](http://localhost:5173/login). The clean database is not a seeded portfolio demo: create synthetic content in the CMS, publish it, and then check the public routes. See [demo guide](portfolio-demo.md).

```sh
pnpm smoke:http
pnpm smoke:readiness
```

Keep origins consistent. Check API/Redis/PostgreSQL/S3 availability if readiness fails. For media uploads use the configured local admin origin, verify bucket CORS and start the media worker. For missing localized public content, check publication status and required locale rather than assuming fallback.

## Testing and shutdown

Use `pnpm verify` and `pnpm docs:check` for the standard workspace quality checks. Coverage and browser checks are run by CI.

For browser acceptance, use a disposable local `corporate_web_test` database (port 5435) with existing migrations deployed, local Redis (6382) and local S3 (9004). Never use the ordinary development or production database. Build contracts, generate Prisma Client, build Admin and Web, and install Chromium with `pnpm exec playwright install chromium`. Stop unrelated processes on ports 4000, 4197 and 3197. Explicitly set `DATABASE_URL` to the disposable database before running:

```sh
BROWSER_E2E_CONFIRMED=true pnpm test:e2e
pnpm test:e2e:summary
```

Use `pnpm test:e2e:list` for discovery only. The runner owns its temporary fixtures and services; inspect isolated resources if interrupted. JSON results are ignored by Git. For infrastructure smoke tests, use only disposable local services and the applicable confirmation guards. `WORKER_RUNTIME_CONFIRMED=true pnpm test:runtime:infrastructure` also requires the existing API smoke safety checks and isolated local PostgreSQL, Redis, SeaweedFS and Mailpit. Never flush shared Redis or reset a shared database. Production build checks use their own fixture namespace; see [production infrastructure](production-infrastructure.md).

Stop application processes in their terminals. `pnpm infra:stop` stops local infrastructure without deleting volumes. Do not use `down -v`, database reset or blanket Docker prune as troubleshooting steps. Keep environment files, credentials, backups and test artifacts out of version control.
