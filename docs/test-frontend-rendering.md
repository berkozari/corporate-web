# CORP-017 C — Frontend component and rendering tests

## Baseline after package B

| Workspace |  Lines | Branches | Functions | Statements |
| --------- | -----: | -------: | --------: | ---------: |
| Admin     | 59.06% |   59.49% |    54.19% |     57.51% |
| Web       | 28.22% |   18.96% |    30.65% |     27.11% |

The inventory contains 204 test files before C. Coverage excludes separate Node and runtime smoke suites. Package B runtime results must be recorded independently.

## Scope

- Block translation manager: session scope, role, draft-only mutation, create/delete, uncertain mutation, preview without fallback.
- Media library: role gate, list/detail, filters, missing variants, error recovery, uncertain uploads.
- Blog and careers: invoke the actual async route functions, render returned elements, use real contract parsing and API clients with mocked fetch; verify locale boundaries and metadata.
- Draft preview: token transport and response privacy headers, invalid input, upstream failures, locale and expiration in the client panel.
- Analytics proxy: origin, consent, content limits, minimal upstream headers, fail-closed responses.

No production sources, schemas, dependency versions or migrations change. React Testing Library and Vitest run with fresh clients and synthetic fixtures. HTTP boundaries are mocked; these are not browser E2E, actual upload, real server transport or WCAG certification. Existing smoke tests remain required. Publishing workspace and other gaps remain for later regression/E2E or follow-up; no blanket threshold is enforced yet.

Run `pnpm verify:corp-017:c`, then the workspace coverage and quality gates. Capture `node scripts/test-quality.mjs coverage` and `node scripts/test-quality.mjs inventory` separately. Do not commit generated reports.
