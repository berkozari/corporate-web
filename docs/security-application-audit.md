# CORP-016 A — Application security audit

## Scope and threat model

Baseline: CORP-016 source archive, after CORP-015 merge. This is a source review and
regression package, not a penetration-test attestation. Run tests against an isolated
local test database; do not use production credentials or records.

| Boundary                   | Asset / threat                                          | Existing or required control                                                                |
| -------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Browser → public web / API | Untrusted input, XSS, abuse                             | Bounded request schemas, structured rich text, consent, rate limits                         |
| Admin → API                | Stolen bearer, forged cookie, privilege escalation      | JWT validation, active database session, origin/CSRF on cookie mutations, permission checks |
| API → PostgreSQL           | Cross-resource access, injection, unauthorized mutation | Owner/parent predicates, parameterized Prisma queries, transaction boundaries               |
| API → object storage       | Untrusted image/PDF, private CV access                  | Staging upload checks, ownership, size/type checks, authorized downloads                    |
| API → Redis / workers      | Abuse, failed jobs, data leakage                        | Bounded limits, restricted queue operations, sanitized logs                                 |
| Maintenance → database     | Unintended deletion                                     | Explicit mode, local target validation, bounded retention, rollback smoke                   |

## Source findings and remediation

| ID      | Severity                  | Evidence before change                                                                                                                               | Remediation / verification                                                                                      |
| ------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| SEC-001 | Medium (defense in depth) | `request-logger.middleware.ts` used a separate serializer with raw pathname and no explicit error serializer; existing safe serializer was not wired | Use `safeHttpSerializers` and constant completion messages. HTTP log capture regression with synthetic secrets  |
| SEC-002 | Low                       | General Admin namespace cache policy was applied after body parsing on some routes or by authentication middleware                                   | Apply `private, no-store` before parsers for the namespace; malformed Admin JSON regression                     |
| SEC-003 | Low                       | `error.middleware.ts` mapped malformed JSON / large bodies but not several parser or route decoding errors, falling back to 500                      | Map known unsupported encoding/charset to 415 and malformed body/path errors to 400 with generic messages       |
| SEC-004 | Low (defense in depth)    | `assertLocalAnalyticsRetention` rejected production but accepted any other environment string when called directly                                   | Require development/test; reject malformed URL without exposing input; preserve exact `schema=public` exception |

Severity is a provisional engineering triage, not a CVSS score. No confirmed exploit or
production data disclosure is asserted. Existing authenticated sessions, roles and
permission grants remain unchanged. EDITOR and AUTHOR currently have no Admin permissions.

## Authentication and resource access review

- `lib/jwt.ts` restricts algorithm, issuer, audience, token type, age and required claims.
- `session-management.repository.ts` checks active sessions and user state, and scopes
  revocation by user ID. `upload.service.ts` binds completion to the uploading user.
- Preview issue and revoke are scoped to the parent page in `revision-preview.service.ts`.
- Existing cookie endpoints validate origin, signed CSRF tokens and unique credentials.
- Add an HTTP regression over every documented Admin operation (baseline: 117 paths,
  209 operations): anonymous requests must return 401, EDITOR/AUTHOR must return 403.
  The role cases stub authentication and all cases replace the Prisma client with a
  fail-fast test double; this does not replace real database IDOR tests. Use random IDs
  and no valid mutation bodies; run against a disposable test database.
- Reuse existing JWT, CSRF, session, media and preview tests. Full cross-resource DB
  validation remains an explicit milestone requirement, not a proven result of this patch.

## Injection and rendering review

- No `$queryRawUnsafe` or `$executeRawUnsafe` matches were found in the reviewed
  application/contracts source. This is a lexical check, not proof against all injection.
- `BlogRichText` validates structured documents and checks link policies;
  page block URLs and navigation are constrained by contracts.
- The explicit `dangerouslySetInnerHTML` in the public web source is JSON-LD;
  review/test serialization rather than introducing a generic HTML sanitizer.
- Existing structured document, navigation, site configuration and SEO tests are reused.

## Run and acceptance

`pnpm verify:corp-016:a` runs focused checks. `pnpm verify` runs the workspace quality
suite. Existing CORP-015 retention and runtime smoke checks should remain green. For actual
resource isolation, use the existing fixture-based `db:smoke:sessions`,
`media:smoke:upload`, `db:smoke:page-block-repository` and
`pages:smoke:revision-preview` commands in a verified isolated local environment.

Actual TypeScript typechecking, Vitest, browser and database/Redis execution must be
recorded from the local environment. No migration, dependency change, role expansion,
production secret rotation, real retention apply, or public indexing change is included.

## Open review items

- Runtime database object ownership/publication checks across domains, including CV and media.
- Production proxy trust, CSP/CORS, distributed rate limits and transport controls (Package B).
- Dependency audit, performance measurements, CI and full security regression (Package E).
- Audit capture is best-effort, not transactional or tamper-proof; retention is local-only.
- Operational log sinks/retention and third-party infrastructure require separate review.
