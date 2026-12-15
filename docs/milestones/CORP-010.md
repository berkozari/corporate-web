# CORP-010 — Corporate Content Modules

## Scope and status

Implementation through CORP-010.10. Local and CI acceptance for the final package must be recorded before milestone closure. No production release is implied.

| Task   | Capability                                               |
| ------ | -------------------------------------------------------- |
| 010.1  | Seven corporate models and separate Turkish translations |
| 010.2  | Service API                                              |
| 010.3  | Project, portfolio and case study API                    |
| 010.4  | Team member API                                          |
| 010.5  | FAQ, testimonial and client API                          |
| 010.6  | Service, project and case study admin UI                 |
| 010.7  | Team, FAQ, testimonial and client admin UI               |
| 010.8  | Atomic editorial ordering and flags                      |
| 010.9  | Bilingual corporate snapshot import into Page Revision   |
| 010.10 | Central regression, production HTTP E2E and CI gate      |

## Architecture

The seven content tables are editorial sources. English is authoritative in each base record; Turkish is stored separately with a unique owner/locale key. Project may reference a client; case study requires exactly one project and the project may have at most one case study. Testimonial may reference a client. Deletion of referenced parent records is restricted. Media references protect ready images for covers, photos and logos. FAQ and testimonial do not have media endpoints. Admin permissions are default-deny with separate module read/create/update/delete scopes; the existing policy grants them to ADMIN.

Ordering uses numeric position with a UUID tie-breaker. Batch editing compares expected position, visibility and featured values and commits all changed records or none. It does not renumber unselected records. Visibility and featured do not directly publish content. Corporate import selects up to ten visible records in a single module and appends independent EN/TR blocks into a clean saved DRAFT with revision version checking and media pins. Both locales must be ready; no fallback. Review, approval, scheduling, preview, restore and unpublish remain in the existing Page Revision workflow. Public pages are served only from the published page projection; editing or deleting sources does not update a previously captured snapshot. To remove content, publish an updated revision or unpublish its page.

## Verification

Stop local API, admin, web and worker processes before running. Keep local Compose infrastructure running. PostgreSQL must be local on 5435, Redis on 6382 and Next E2E port 3110 must be free. The corporate runner does not deploy migrations: use `pnpm db:migrate:status` and, only for the intended local database, apply pending migrations before running if needed.

```sh
pnpm corporate:test:regression
pnpm verify:corp-010
pnpm corporate:verify
pnpm publishing:verify
pnpm localization:verify
pnpm verify
pnpm docs:check
git diff --check
```

The corporate runner has 25 sequential stages: four foundation checks, ten feature test commands, the model smoke, nine HTTP smoke commands and one E2E. The E2E builds Next and tests eight groups across actual HTTP requests and rendered HTML, using a unique fixture page, service, FAQ, media metadata and users. It checks both locales, approval gates, old-version conflicts, media pin retention, source isolation and unpublish. The all-module smoke checks remain separate. It verifies IMAGE/GALLERY HTML and real WebP bytes through both API and Next proxy, with access denied before publication and after unpublish. It does not perform browser UI automation. Initialize the private local bucket with `pnpm storage:init` before running. The CI corporate runtime job runs the runner on its own infrastructure; the existing runtime job still runs publishing and localization regressions. The final gate fails if any required job fails.

## Boundaries and closure checklist

- Public IMAGE/GALLERY use the page-scoped, locale-specific public media endpoint and same-origin Next proxy. Only verified READY MEDIUM WebP variants referenced in published blocks are served. No public bucket or original delivery. Local E2E and browser checks must pass before closure.
- Import is append-only, not live sync or recursive relation expansion. There are no independent public corporate collection or detail routes.
- The runner is HTTP E2E, not Playwright. Manual browser acceptance from 010.6–010.9 remains a separate requirement, including role guards, editing, media selection, dirty state, conflict handling and public page publication.
- Fixture cleanup is scoped to each test; never reset the database or flush Redis to recover a failed run. If a run is interrupted forcibly, inspect only its own unique fixture records before cleanup.
- Check `git status`, the full diff, formatting, OpenAPI and absence of secrets/local fixture files. Record actual local outputs and browser results in the PR. Commit on `feature/corporate-content`, push, open a PR to `main`, verify all CI jobs including Corporate Content Runtime and CI Quality Gate, then merge after review and required gap resolution. Update local main after merge.

See ADRs 0081–0090 for detailed decisions.
