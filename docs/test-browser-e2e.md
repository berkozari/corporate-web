# CORP-017 D — Browser end-to-end testing

## Scope

- Playwright Test, pinned root dev dependency; Chromium desktop, one worker, no retries.
- Actual Express API, production-built Vite preview, and Next standalone server.
- Actual PostgreSQL authentication, revision mutations and Redis rate limiting. No HTTP mocks.
- Three browser tests: anonymous access/login/reload/logout, AUTHOR access denial, and CMS creation, revision editing with a bilingual rich-text block, secure preview and revocation, review/approval, publish/unpublish, language isolation, and missing public media denial.
- Positive upload/processing, scheduled publication, real email and contact/career workflows remain covered by the separate infrastructure/HTTP smoke suites where applicable. This first browser suite does not establish browser acceptance of those additional workflows.

## Isolation

Use only a disposable local `corporate_web_test` database on port 5435, with migrations deployed and optionally system settings seeded, local Redis on 6382, and local S3 endpoint on 9004. Stop other processes on ports 4000, 4197 and 3197. Do not point the suite at the ordinary development database or remote services. It does not run migrations or start workers. No S3 objects are uploaded or removed. Fresh signing keys isolate rate limiter keys; they expire naturally. The runner creates random fixture users with `.invalid` email addresses and removes their sessions, pages, media references and users in `finally`. Audit entries may remain in the disposable database. If forcibly killed, inspect fixtures before rerunning; do not use blanket deletion or reset on normal data.

Run `pnpm test:e2e:list` to discover tests without running them. Install the Chromium binary once with `pnpm exec playwright install chromium`. Build contracts, generate the Prisma client, and build admin and web before running. Set `DATABASE_URL` explicitly to the local disposable test database, then run:

```bash
CORP_017_BROWSER_CONFIRMED=true pnpm test:e2e
```

The runner checks the target database identity and reserved ports before creating fixtures, starts and stops its own services, and copies only ignored standalone build assets. Browser routes reject requests to external origins. Credentials are random and temporary; no persisted auth state, trace, screenshot or video is generated. Never commit the ignored JSON report or diagnostic output.

`test-results/corp-017-browser.json` records test outcomes. The browser suite is separate from Vitest coverage and the inventory's scoped test-file count. CI integration and final coverage gates belong to Package E. The expected success marker is `[CORP017_BROWSER] PASS: browser suite and fixture cleanup` only after successful browser execution and cleanup.
