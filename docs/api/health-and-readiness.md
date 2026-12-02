# Health and Readiness

## Endpoints

| Endpoint             | Purpose                 |
| -------------------- | ----------------------- |
| /api/v1/health       | API process information |
| /api/v1/health/live  | Process liveness        |
| /api/v1/health/ready | Dependency readiness    |

## Required Dependencies

- PostgreSQL
- Redis

Readiness returns HTTP 200 when both dependencies are ready.

An unavailable dependency causes HTTP 503.

Liveness remains independent of dependency availability.

## Logging

HTTP serializers expose only allowlisted metadata.

Request headers, cookies, raw URLs and request bodies
must not be included in automatic HTTP logs.

## Verification

Healthy infrastructure:

    pnpm smoke:readiness

Expected unavailable infrastructure:

    pnpm smoke:readiness --unready

OpenAPI verification:

    pnpm docs:check

## Architecture Reference

ADR-0014: Logging, Health and Readiness.
