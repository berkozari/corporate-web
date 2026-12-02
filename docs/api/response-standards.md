# API Response Standards

## Success Response

    {
      "success": true,
      "data": {}
    }

## Error Response

    {
      "success": false,
      "error": {
        "code": "NOT_FOUND",
        "message": "Resource not found",
        "requestId": "request-uuid"
      }
    }

## HTTP Status Codes

| Status | Description                          |
| ------ | ------------------------------------ |
| 200    | Successful operation                 |
| 201    | Resource created                     |
| 202    | Operation accepted                   |
| 204    | Successful operation without content |
| 400    | Invalid request                      |
| 401    | Authentication required              |
| 403    | Insufficient permissions             |
| 404    | Resource not found                   |
| 409    | Resource conflict                    |
| 413    | Payload too large                    |
| 415    | Unsupported media type               |
| 429    | Too many requests                    |
| 500    | Unexpected server error              |
| 503    | Service temporarily unavailable      |

## Response Helpers

- successResponse
- sendSuccess
- sendCreated
- sendNoContent

## Error Handling

Services raise domain-specific errors.

Repositories translate known persistence errors.

The global middleware normalizes supported errors and
serializes standardized HTTP responses.

Unexpected errors use generic response messages.

Error code identifiers remain stable across releases.

## Security

HTTP error responses must not expose:

- Stack traces.
- Database credentials.
- Raw SQL statements.
- Internal database metadata.
- Sensitive application configuration.

## Request Correlation

Use the existing request ID middleware to correlate
HTTP responses with server-side logs.

## Architecture Reference

ADR-0011: API Response and Error Standards.
