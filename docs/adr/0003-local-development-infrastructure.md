# ADR-0003: Local Development Infrastructure

## Status

Accepted

## Context

The corporate website and headless CMS platform requires
database persistence, background job processing, object
storage and email delivery.

Developers need a consistent and reproducible local
environment without installing every infrastructure
service directly on the host operating system.

## Decision

Use Docker Compose to manage local infrastructure services.

Application processes run directly on the host during
development, while infrastructure dependencies run
inside Docker containers.

## Infrastructure Services

| Service         | Technology    | Host Port |
| --------------- | ------------- | --------- |
| Database        | PostgreSQL 17 | 5435      |
| Cache and Queue | Redis 7.4     | 6382      |
| Object Storage  | SeaweedFS     | 9004      |
| SMTP            | Mailpit       | 1025      |
| Email Dashboard | Mailpit       | 8025      |

The object storage provider selection is documented
separately in ADR-0004.

## Configuration

- Use environment variables for infrastructure settings.
- Maintain a version-controlled .env.example file.
- Exclude local environment files from version control.
- Bind infrastructure ports to the loopback interface.
- Use named Docker volumes for persistent data.
- Configure service health checks.
- Use a dedicated Docker Compose network.
- Enable Redis AOF persistence.
- Configure Redis with the noeviction memory policy.

## Infrastructure Lifecycle

Provide root workspace commands for infrastructure
configuration, startup, shutdown, restart, diagnostics
and verification.

The infrastructure verification script validates
service connectivity and relevant configuration.

## Alternatives Considered

### Native Host Installation

Installing infrastructure services directly on each
developer machine increases environment inconsistency
and maintenance requirements.

### Fully Containerized Development

Running every application inside containers provides
stronger isolation but introduces additional complexity
for hot reloading and local debugging.

## Consequences

### Positive

- Reproducible development environments.
- Simplified infrastructure management.
- Persistent local development data.
- Consistent infrastructure verification.
- Easier CI integration.

### Negative

- Docker is required for local integration testing.
- Infrastructure services consume host resources.
- Container image availability depends on upstream
  registries.

## Future Considerations

Production containerization, backup and recovery,
resource limits, network isolation and deployment
configuration will be addressed in later milestones.
