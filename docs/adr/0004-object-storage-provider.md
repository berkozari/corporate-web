# ADR-0004: Object Storage Provider

## Status

Accepted

## Context

The CMS requires object storage for images, documents
and other media assets.

The storage architecture must support local development
and future production environments without tightly
coupling application code to a specific vendor.

MinIO was initially selected as the local S3-compatible
object storage provider.

The selected MinIO container image could not be pulled
from its registry during infrastructure setup.

## Decision

Use SeaweedFS as the local S3-compatible object storage
provider.

Maintain an S3-compatible storage abstraction so that
the application is not directly dependent on SeaweedFS
implementation details.

## Local Configuration

- Run SeaweedFS through Docker Compose.
- Use persistent Docker volumes.
- Expose the S3 gateway through host port 9004.
- Bind the exposed port to the loopback interface.
- Configure credentials through environment variables.
- Require authentication for S3 operations.
- Verify service availability through health checks.

## Application Integration

The application storage layer will use the S3 API.

The following configuration values will remain
environment-specific:

- S3 endpoint.
- S3 region.
- Access key.
- Secret key.
- Bucket names.
- Path-style addressing configuration.

AWS SDK integration and authenticated object operations
will be implemented during the media management
milestone.

## Alternatives Considered

### MinIO

Provides an S3-compatible interface but was not selected
for the current local environment because the selected
container image was unavailable during setup.

### AWS S3

Provides managed object storage but introduces cloud
credentials, network dependencies and potential costs
for local development.

### Local Filesystem

Simple to implement but does not provide an equivalent
S3-compatible development and production architecture.

## Consequences

### Positive

- S3-compatible local development environment.
- Reduced dependency on a specific cloud provider.
- Persistent local object storage.
- No production cloud credentials required for
  local development.

### Negative

- S3 compatibility must be verified for the operations
  required by the application.
- SeaweedFS introduces an additional infrastructure
  component to maintain.

## Validation

The foundation milestone verifies storage service
health, S3 gateway connectivity and rejection of
unauthenticated requests.

Authenticated upload, download, presigned URL and
object lifecycle operations are deferred to media management.

## Future Considerations

Production object storage selection, bucket policies,
media retention, CDN integration and signed URL
security will be addressed in later milestones.
