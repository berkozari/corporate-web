# CORP-017 — Testing & Quality Assurance

## Scope and status

Implementation packages A–E are complete. Final local V8 coverage and inventory reports have been reviewed; all twenty regression floors pass. The developer reported successful browser validation after the locator and discovery reporter fixes. The refreshed browser JSON summary has not been independently reviewed. Full infrastructure acceptance and GitHub Actions validation must be confirmed before merge.

| Package | Scope                                                                                  |
| ------- | -------------------------------------------------------------------------------------- |
| A       | Test inventory, workspace V8 coverage, analytics retention unit tests                  |
| B       | Infrastructure regression, publication attempt and system worker reliability tests     |
| C       | Admin component tests, public rendering and secure proxy tests                         |
| D       | Guarded Chromium authentication, authorization, CMS and publishing E2E                 |
| E       | Coverage floors, focused contract and Redis tests, accessibility smoke, CI integration |

## Final measured coverage

The final local reports record 530 source files across five workspaces. The measurement includes Vitest V8 source coverage only, not separate Node tests, runtime smoke scripts or Playwright scenarios.

| Workspace | Lines (%) | Branches (%) | Functions (%) | Statements (%) |
| --------- | --------: | -----------: | ------------: | -------------: |
| Contracts |     94.56 |        84.88 |         78.72 |          93.71 |
| API       |     44.03 |        37.30 |         33.20 |          42.44 |
| Worker    |     30.61 |        25.00 |         40.00 |          30.61 |
| Admin     |     63.66 |        64.40 |         58.06 |          62.02 |
| Web       |     50.35 |        41.89 |         51.26 |          48.73 |

| Workspace | Package A lines (%) | Final lines (%) | Gain (percentage points) |
| --------- | ------------------: | --------------: | -----------------------: |
| Contracts |               89.23 |           94.56 |                     5.33 |
| API       |               43.08 |           44.03 |                     0.95 |
| Worker    |               10.20 |           30.61 |                    20.41 |
| Admin     |               59.06 |           63.66 |                     4.60 |
| Web       |               28.22 |           50.35 |                    22.13 |

Across the same measured denominators, covered lines increased from 5,816 to 6,294 (+478), branches from 4,121 to 4,669 (+548), functions from 1,609 to 1,754 (+145), and statements from 6,222 to 6,747 (+525). These are sums of workspace coverage counters, not total-system coverage.

## Test inventory

| Workspace    | Initial | Final |
| ------------ | ------: | ----: |
| Contracts    |      31 |    32 |
| API          |      98 |   101 |
| Worker       |       2 |     4 |
| Admin        |      50 |    52 |
| Web          |      10 |    14 |
| Root scripts |       9 |    13 |
| Total        |     200 |   216 |

The inventory counts test files, not executed cases. It excludes the two Playwright spec files (four browser cases) and standalone runtime scripts.

## Regression floors

| Workspace | Lines (%) | Branches (%) | Functions (%) | Statements (%) |
| --------- | --------: | -----------: | ------------: | -------------: |
| Contracts |        89 |           70 |            65 |             87 |
| API       |        43 |           37 |            32 |             42 |
| Worker    |        23 |           20 |            23 |             23 |
| Admin     |        63 |           64 |            58 |             62 |
| Web       |        50 |           41 |            51 |             48 |

The final coverage gate report records 20/20 passing metrics. `pnpm test:coverage` runs fresh workspace coverage; `pnpm test:coverage:gate` compares unrounded covered/total counts to integer floors derived from Package C. Missing, empty or invalid reports fail. The floors allow limited regression and are not long-term coverage targets. Do not lower floors to fix a failed test; investigate the change and review policy adjustments explicitly. HTML reports remain local under each workspace's coverage directory.

## Browser and accessibility

`pnpm test:e2e` uses the guarded runner and dedicated local `corporate_web_test` database. Four cases cover authentication, AUTHOR authorization, CMS revision/preview/publication/unpublication with EN/TR isolation, and selected accessibility rules on EN/TR home and Admin login. The accessibility smoke runs ten selected axe-core rules and keyboard focus checks; it is not full WCAG compliance. Positive media upload, scheduled publication and contact/career submission are not browser-covered by this suite; existing runtime and HTTP smoke tests remain necessary.

The preview-revocation assertion targets the alert containing the expected message instead of the separate Next.js route announcer. Test discovery uses `--reporter=list` to avoid overwriting the execution JSON with skipped cases. The developer reported successful validation after these fixes. `pnpm test:e2e:summary` must return four expected, zero unexpected, zero flaky, zero skipped and `pass: true`. The earlier discovery-only summary was invalid as execution evidence; the refreshed aggregate report was not supplied for independent review.

Do not upload raw browser JSON, screenshots or traces. Use aggregate counters only.

## CI

Application Tests runs the workspace coverage suite, coverage gate, Web i18n Node tests and root script regression. Browser E2E & Accessibility runs on a fresh hosted runner, with its own Compose test database and loopback services. It builds Admin and Web, runs Chromium and the system worker reliability smoke, publishes aggregate browser counters, and tears down its disposable infrastructure. The final CI Quality Gate requires both jobs plus the existing required jobs. Coverage reports are Vitest-only; separate runtime and browser tests do not contribute to their counters.

## Final acceptance

| Evidence                                                              | Status                                                                          |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Test inventory                                                        | 216 files, reviewed                                                             |
| Final V8 coverage                                                     | Five workspaces, reviewed                                                       |
| Coverage regression gate                                              | 20/20 PASS, reviewed                                                            |
| Browser E2E and accessibility                                         | Successful per developer; refreshed aggregate report not independently reviewed |
| Strict/frozen install, full workspace validation and dependency audit | Confirm final local results before merge                                        |
| Full guarded infrastructure regression                                | Confirm completion separately                                                   |
| GitHub Actions Quality Gate                                           | Pending PR                                                                      |
| Reviewed merge into main                                              | Pending                                                                         |

Local commands (repository root, isolated services only):

```bash
pnpm install --frozen-lockfile --strict-peer-dependencies
pnpm verify:corp-017:e
pnpm docs:check
pnpm verify
pnpm audit --audit-level moderate
git diff --check
```

Run the guarded infrastructure regression only against its approved isolated test services and the browser suite only with its dedicated test database. Do not use production data. If a check has already been completed successfully against the final code, retain that evidence rather than repeating it unnecessarily.

```bash
CORP_017_RUNTIME_CONFIRMED=true pnpm test:runtime:corp-017:b
```

```bash
CORP_017_BROWSER_CONFIRMED=true pnpm test:e2e
pnpm test:e2e:list
pnpm test:e2e:summary
```

## Remaining limitations

API and Worker coverage remain well below the long-term targets. Priority gaps include revision orchestration, blog publication, repository execution paths, worker startup and public media proxies. The browser suite uses Chromium only and selected accessibility rules. Runtime, browser and coverage measurements serve different purposes; passing the floors does not establish complete business-rule coverage, production reliability, capacity or accessibility certification. Continue expanding coverage in future maintenance work without reducing the measured scope to improve percentages.
