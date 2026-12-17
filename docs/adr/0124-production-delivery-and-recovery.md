# ADR-0124: Production delivery and recovery boundaries

## Status

Accepted for the production infrastructure deployment candidate; live deployment acceptance remains pending.

## Context

Local infrastructure, browser fixtures and production services have different trust and lifecycle requirements. Production media uploads require browser-accessible HTTPS signed URLs. Release evidence must distinguish build integrity from real operational readiness.

## Decision

Use a separate production Compose project with Nginx TLS edge, standalone Next.js, static Admin, API, system/media/publication workers and private PostgreSQL and Redis. Keep SeaweedFS and Mailpit local; use a private external HTTPS S3-compatible bucket in production. Keep secrets host-managed and out of build arguments. Use a separate Prisma operations image for explicit migrations.

CI validates the eight service image tags, runtime users, offline probes and SHA-256 metadata. Local image IDs are not registry digests or signed attestations. A disposable PostgreSQL recovery drill applies committed migrations and verifies a restored synthetic row. Live backup/health operations require explicit authorization; do not automate destructive restore or schema rollback.

## Consequences and alternatives

A single-host Compose deployment is simpler to operate for this project than Kubernetes or separate domain services, but does not establish high availability or automatic failover. External S3 decouples object storage from the host; bucket CORS, access policy and off-site recovery still require provisioning. A managed database or secret manager may be appropriate later. Keep migration compatibility, prior image retention, backups and separate S3/Redis recovery policies in the deployment plan.

## References

- [Production infrastructure](../production-infrastructure.md)
- [Image artifacts](../production-image-artifacts.md)
- [Production operations](../production-operations.md)
- [ADR-0004: Object storage provider](0004-object-storage-provider.md)
