# OpenAPI and REST API guide

The generated [OpenAPI 3.1 specification](../../apps/api/docs/openapi/openapi.json) is the endpoint-level source of truth. The checked-in snapshot contains **143 path templates and 235 HTTP operations**. Counts are from the specification, not a live server probe.

## Development access

- Swagger UI: http://127.0.0.1:4000/api-docs/
- Raw JSON: http://127.0.0.1:4000/openapi.json
- API prefix: `/api/v1`

These documentation endpoints are disabled in production. Swagger UI uses local assets, no external validator and no persistent authorization. Do not expose private APIs merely to host documentation.

## API groups

Operations are grouped by their first OpenAPI tag (each operation counted once).

| Tag                | Operations |
| ------------------ | ---------: |
| Analytics          |          2 |
| Audit Logs         |          1 |
| Authentication     |          8 |
| Blog Authors       |          7 |
| Blog Categories    |          9 |
| Blog Posts         |         15 |
| Blog Tags          |          9 |
| Case Studies       |         12 |
| Clients            |         12 |
| Contact Management |          6 |
| FAQs               |         10 |
| Health             |          3 |
| Job Applications   |          8 |
| Job Openings       |         10 |
| Media              |          7 |
| Monitoring         |          1 |
| Navigation         |          4 |
| Pages              |         48 |
| Projects           |         12 |
| Public Blog        |          3 |
| Public Contact     |          1 |
| Public Site        |          3 |
| Search             |          1 |
| Services           |         12 |
| Site Configuration |          4 |
| System Settings    |          5 |
| Team Members       |         12 |
| Testimonials       |         10 |

## Request and authentication conventions

- Public reads use published content and locale-specific routes. Administrative requests require server-side permission checks; refer to each operation's security and parameters.
- `GET /api/v1/auth/csrf` with `X-CSRF-Token: fetch` issues pre-session CSRF material; retain cookies. Login requires a trusted Origin, matching CSRF header/cookies and valid credentials.
- `POST /api/v1/auth/login` returns an access JWT and sets a host-only refresh cookie. Protected bearer requests use `Authorization: Bearer <token>`.
- Use `purpose=session` when obtaining session-bound CSRF material. `POST /api/v1/auth/refresh` requires the refresh cookie, trusted Origin and matching CSRF material; it rotates credentials. Session mutation/logout requirements are documented per operation. Do not store refresh tokens in browser JavaScript or log access tokens.
- See [response standards](response-standards.md), [pagination standards](pagination-standards.md) and [health and readiness](health-and-readiness.md). Do not assume every operation is unauthenticated or that every successful response has a JSON body.

## Read-only local examples

```sh
curl --fail http://127.0.0.1:4000/api/v1/health/live
curl --fail http://127.0.0.1:4000/api/v1/health/ready
curl --fail http://127.0.0.1:4000/openapi.json
```

Readiness depends on configured dependencies. Use the admin UI for interactive authentication and publishing rather than exporting session cookies into examples or screenshots.

## Maintain the specification

The source is `apps/api/src/docs/openapi.spec.ts` and its imported domain specifications; shared schemas live in `apps/api/src/docs/openapi.schemas.ts` and `packages/contracts`. Implement the endpoint, update validation and docs, then run:

```sh
pnpm docs:generate
pnpm docs:lint
pnpm docs:check
```

`docs:check` detects generated JSON drift and validates the specification. Do not manually invent new endpoints or bypass the drift check. See [ADR-0013](../adr/0013-openapi-documentation.md).
