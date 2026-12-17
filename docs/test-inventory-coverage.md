# CORP-017 A — Test inventory and backend coverage

Status: implementation prepared; workspace coverage baseline and local Vitest verification pending.

## Source inventory

The CORP-017 starting source archive contains 200 test files in the selected test directories and root `scripts/` directory. This counts filenames, not test cases or execution results.

| Scope        | Unit files | Integration files | Other test files | Total |
| ------------ | ---------: | ----------------: | ---------------: | ----: |
| API          |         76 |                22 |                0 |    98 |
| Admin        |         25 |                25 |                0 |    50 |
| Web          |          3 |                 5 |                2 |    10 |
| Worker       |          2 |                 0 |                0 |     2 |
| Contracts    |         30 |                 0 |                1 |    31 |
| Root scripts |          0 |                 0 |                9 |     9 |
| Total        |        136 |                52 |               12 |   200 |

The inventory deliberately excludes infrastructure smoke runners, test configuration files, and the application OpenAPI specification. Files outside the enumerated test directories are not included. Package A adds one API test file and one root script test file, bringing the source inventory to 202 files.

`pnpm test:inventory` produces a deterministic path inventory. The classification by directory is not a claim that tests use real services. The separate `test:regression:scripts` command collects existing root Node test files and the Node-based page metadata and publishing workflow tests. The existing Web message catalog suite remains part of `pnpm test`.

## Coverage baseline

All five testable workspaces use Vitest 5.1.2. The API already declares `@vitest/coverage-v8` 5.1.2; the same exact development dependency is now declared in the four other testable workspaces. Regenerate the pnpm lockfile using strict peer validation, then confirm a frozen installation. Do not delete the lockfile or relax peer dependency checks.

Run `pnpm test:coverage` from the workspace root. It builds shared contracts, generates Prisma for API tests, runs all existing Vitest suites sequentially by workspace with V8 instrumentation, then summarizes their JSON reports. The existing Vitest test discovery, environment annotations, and mocks are preserved. The Admin configuration still contains its existing Vite build and proxy options. Coverage is not enabled for ordinary test or build commands.

Each workspace emits `coverage/index.html` and `coverage/coverage-summary.json` (plus terminal output). Source include patterns cover application TypeScript and TSX as appropriate, including entrypoints and currently untested modules. Generated Prisma sources and declaration files are excluded. The API's previous blanket exclusions for constants, types directory, and the entrypoint are removed. Coverage is per-workspace and does not merge imported built contracts into consumer coverage. The baseline does not instrument the separate Node test runner, real PostgreSQL/Redis/MinIO smoke tests, Playwright, or external services. Use isolated local test infrastructure and the repository's existing test environment; never point tests at production. No test data is added to tracked source.

Use `node scripts/test-quality.mjs coverage` after a successful full coverage run to obtain a machine-readable report with line, branch, function, and statement counts and percentages per workspace, plus up to ten files ranked by uncovered branches and then uncovered lines. A missing, malformed, empty or out-of-source report fails rather than being treated as zero or successful coverage. Zero-denominator metrics are reported as null. A summary alone does not establish report freshness; regenerate coverage before publishing a new baseline.

No coverage thresholds are enforced yet. CI policy is intentionally deferred to Package E after actual baseline measurement. File counts and coverage percentages do not establish behavioral correctness.

## Backend gap analysis

- Analytics retention has policy unit tests and a real rollback-only smoke test. The retention service itself had no direct unit test in the starting archive. The new suite exercises dry-run safety, explicit apply gates, invalid batch bounds, denied/missing lock, ordered limited selection, scoped cutoff and deletion predicates, report counts, and failure propagation to the caller's transaction. Its transaction client is a test double; it does not perform real deletion or prove PostgreSQL rollback semantics.
- Public analytics already has HTTP integration tests for consent, publication, rate limits, and validation. Preserve them in the Package A targeted regression; no need to recreate those tests.
- Worker has two test files in its own workspace; the API also owns publication, email, and media worker entrypoints. Real worker failure recovery, storage lifecycle, and distributed behavior remain Package B work. Do not conflate worker workspace counts with all background processing tests.
- Public Web and Admin component/rendering gaps will be prioritized in Package C using actual coverage and source behavior. Browser workflows remain Package D.

## Local acceptance

1. Install dependencies and confirm the frozen lockfile under strict peer dependency checking.
2. Format changed files; run `pnpm verify:corp-017:a`.
3. Run `pnpm test:coverage` and save the inventory and coverage summary. Inspect each workspace's HTML report for actual source gaps.
4. Run existing docs, full workspace, and whitespace checks. Keep generated coverage and benchmark reports out of Git.

No application feature behavior, schema, migration, production dependency version, or CI workflow is changed by this package. Full test execution and coverage values are pending local verification; no unmeasured percentage or compliance claim is made.
