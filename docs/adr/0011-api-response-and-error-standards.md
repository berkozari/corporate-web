# ADR-0011: API Response and Error Standards

## Status

Accepted

## Context

The API requires consistent success and error responses
across application domains.

Persistence errors, domain errors and unexpected failures
must be translated without exposing internal details.

## Decision

Preserve the existing API response contracts introduced
during the foundation milestone.

Use centralized response helpers and a global error
normalization layer.

## Success Responses

Use a success envelope containing success and data.

Use HTTP status codes to communicate operation outcomes.

Return HTTP 204 without a response body.

## Error Responses

Use the existing standardized error envelope.

Provide stable error codes, safe messages and request
correlation identifiers.

Maintain backward compatibility with existing error codes.

## Error Translation

Translate known domain errors into application errors.

Translate known persistence errors at the repository
boundary where possible.

Use global Prisma error normalization as a fallback.

Translate Zod validation errors into HTTP 400 responses.

Preserve existing middleware handling for malformed
requests, payload limits and unknown errors.

## Security

Do not expose stack traces, credentials, raw SQL or
database metadata in HTTP responses.

Use generic messages for unexpected server failures.

Retain safe request correlation information.

## Testing

Test response construction independently.

Test error normalization without database connectivity.

Test HTTP response behavior using an isolated Express
application.

Retain existing application and runtime regression tests.

## Future Considerations

Introduce field-level validation details and pagination
contracts in shared API contracts.

Document endpoint responses through OpenAPI in OpenAPI documentation.

Review logging and request correlation in request logging and correlation.
