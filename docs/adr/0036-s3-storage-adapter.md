# ADR-0036: S3-compatible storage adapter

## Status

Accepted

## Decision

Use AWS SDK v3 against the existing SeaweedFS S3 endpoint. Storage configuration is validated lazily; unrelated API and CI tests do not require storage credentials. Use explicit credentials, path-style addressing and HTTPS in production. Local HTTP is limited to loopback. Never log raw SDK errors or credentials.

Use separate local bucket initialization and verification commands. Initialization creates only after a confirmed not-found response and never requests a public ACL. The smoke test checks authenticated round-trip bytes and denial of unsigned reads and writes. It uses unique staging keys and cleans up only those keys. It does not establish production IAM policy or comprehensive bucket privacy.

The adapter supports bounded internal byte writes, metadata, streaming reads and object deletion using canonical media keys. Consumers must consume or destroy GET bodies and bound streamed reads; errors during body consumption occur after the adapter returns. Do not infer file validity from HEAD metadata or ETag. SDK optional automatic checksums are limited for compatibility; content validation and SHA-256 verification are separate upload lifecycle responsibilities. SDK retries are disabled to avoid ambiguous automatic mutation replay.

## Deferred

Presigned URLs, browser CORS, upload limits, MIME verification, immutable promotion, production scoped identities and policies, readiness integration, worker integration, variant keys and public delivery are subsequent tasks. No media routes or database changes are introduced here.
