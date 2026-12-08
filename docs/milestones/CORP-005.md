# CORP-005 — Media Management

## Scope

| Task   | Deliverable                                       |
| ------ | ------------------------------------------------- |
| 005.1  | MediaAsset model and lifecycle rules              |
| 005.2  | Private S3-compatible storage adapter             |
| 005.3  | Signed staging upload and exact-byte verification |
| 005.4  | Metadata and cleanup                              |
| 005.5  | Sharp WebP variants                               |
| 005.6  | Durable dispatch, retry and processing fencing    |
| 005.7  | Admin media API and OpenAPI                       |
| 005.8  | Browser upload and library UI                     |
| 005.9  | Reusable picker, reference guards and deletion    |
| 005.10 | Unified development workers, regression and CI    |

## Local development

Prepare the existing local environment, run `pnpm infra:up`, apply the committed Prisma migrations with `pnpm --filter @corporate-web/api db:migrate:deploy`, then run `pnpm storage:init` and `pnpm storage:cors:admin`. Start API and admin in separate terminals using existing scripts. `pnpm worker:dev` builds contracts and starts both workers. `pnpm worker:system` and `pnpm worker:media` remain available separately. Do not start duplicate development worker groups. Stop the group with Ctrl+C before running isolated smoke tests. The media worker remains in the API workspace; the supervisor is not a production process manager.

## Verification

Stop API/admin/normal workers before `pnpm media:verify`. Use only the local test/development infrastructure, with migrations applied. The command initializes the local bucket, runs model/storage/upload/lifecycle/processing/queue/library/CORS/deletion smoke checks serially and stops on failure. Existing CORS policy must match the local policy; do not replace a different policy blindly. The CORS command can configure the local bucket. `pnpm verify:corp-005` checks static wiring, not runtime security. Run workspace `pnpm verify`, `pnpm build`, `pnpm docs:check` and `git diff --check`. CI runs the static audit and runtime regression in existing jobs. Actual browser upload/processing/preview/edit/delete still needs manual verification. The picker is now covered independently; future content forms must mount it and use reference helpers in their content transaction.

## Boundaries

Only JPEG/PNG/WebP images (8 MiB, 20 megapixels) are accepted. Original objects remain private. Presigned upload/preview grants expire but are not immediately revocable. Storage and database commits are separate systems. Processing fencing limits stale publication but does not eliminate all orphan variants. Bucket-wide orphan reconciliation, late upload reconciliation, production worker package extraction, resource isolation, production CORS and browser E2E automation remain follow-up work. Do not use a raw media ID from future content without checking readiness and registering references transactionally. Static verification does not prove authorization or infrastructure behavior.
