# ADR-0014: Logging, Health and Readiness

## Status

Accepted

## Context

The API requires structured operational logging and
independent liveness and readiness checks.

Dependency failures must not be treated as process
liveness failures.

## Decision

Maintain independent health and liveness endpoints.

Introduce a readiness endpoint that checks PostgreSQL
and Redis connectivity.

## Readiness

- Return HTTP 200 when required dependencies are ready.
- Return HTTP 503 when any dependency is unavailable.
- Apply a two-second dependency response deadline.
- Share concurrent in-flight dependency checks.
- Avoid automatic Redis reconnect attempts during probes.
- Close temporary Redis probe connections.
- Disable caching of readiness responses.

## Logging

- Preserve request correlation identifiers.
- Use allowlisted HTTP log fields.
- Exclude request headers, cookies, bodies and URLs.
- Log application server errors using safe metadata.
- Do not expose raw dependency errors.

## Limitations

A response timeout does not cancel the underlying
database operation.

Storage and SMTP are not mandatory readiness
dependencies at this stage.

## Testing

Verify healthy and unhealthy dependencies using unit,
integration and runtime smoke tests.

Preserve independent process liveness during dependency
failures.

## Consequences

Improved failure detection and operational visibility.

Reduced exposure of sensitive request information.

Readiness can be used by future deployment infrastructure.
