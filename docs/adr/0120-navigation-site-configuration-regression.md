# ADR 0120: Navigation and site configuration regression boundary

- Status: Accepted for CORP-013; final CI evidence pending
- Scope: CORP-013.10

## Context

Navigation, site branding, company information, legal references and visitor consent share the published localized read model. Earlier isolated tests cover individual repositories and routes. Milestone acceptance also requires combined checks and a real API/Next.js runtime check without overwriting developer data.

## Decision

- Keep the two reserved keys private, versioned and writable only via the managed admin endpoints. Retain existing transactional media-reference protection and public WebP proxy.
- Keep the public read model explicitly projected and strictly localized. An unpublished page or invalid localized variant cannot resolve as a navigation or legal target.
- Keep persistent caching disabled for this configuration. A complete reload reads the current state; no cross-request Redis cache or cross-tab live refresh is added.
- Run existing model and repository smoke checks in a fresh GitHub-hosted CI job. They require unused menu locations. Do not delete developer menus to make tests pass.
- Commit synthetic cross-module fixture rows only inside the dedicated disposable CI database after verifying that pages, menus and managed setting keys are absent. The job checks local DB host, port, database name, non-production mode and explicit CI opt-in. An unsuccessful fixture transaction rolls back. The CI job destroys its isolated Compose volumes during cleanup.
- Run read-only HTTP/SSR verification on a real API process and a built Next.js standalone server, using the synthetic configured state. Developers may run the same read-only check against their running local applications. This is not a Playwright browser suite; interactive browser acceptance remains separate.

## Consequences and limits

The CI quality gate now includes Navigation & Site Runtime. The smoke check verifies publication read-model behavior, not the entire editorial publishing command pipeline; previous publishing tests remain responsible for that. Configured local branding can be checked through both HTTP endpoints. The CI fixture deliberately has no binary logo/favicon, so CI checks absent-media handling and the existing repository smoke checks reference consistency. Real media object delivery and visitor interactions are covered by reported browser acceptance, not newly automated browser tests.

Consent preference storage and version invalidation do not by themselves establish legal compliance or audit-grade proof of consent. No third-party tracking scripts are introduced. Actual legal texts, tracker inventory, consent enforcement, retention and production security/compliance review are separate requirements.
