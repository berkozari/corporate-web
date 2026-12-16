# ADR-0112: Contact and Career Test Isolation

## Status

Accepted

## Context

Contact and career UI tests previously imported public web
components directly from the admin application's test suite.

This introduced cross-application React resolution and
TypeScript environment coupling.

## Decision

- Keep management and navigation tests in apps/admin.
- Keep public submission form tests in apps/web.
- Use application-local Vitest environments.
- Preserve all existing UI test assertions.
- Keep React and React DOM versions aligned.
- Include web tests in the workspace test command.
- Provide a centralized contact and career regression runner.
- Keep destructive integration checks opt-in.

## Consequences

- Admin and web tests have independent dependency resolution.
- Admin browser types no longer need Node globals solely
  for public submission configuration tests.
- Existing management and public submission behavior remains
  unchanged.
- Offline verification does not execute retention smoke tests.
- Integration verification requires explicit operator confirmation.

## Verification

- Admin management: 6 tests.
- Admin navigation: 21 tests.
- Web public submission: 5 tests.
- Regression runner: 8 tests.
