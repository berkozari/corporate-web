# Architecture decisions

Corporate Web uses a modular TypeScript monorepo with explicit domain and infrastructure boundaries. These records explain the design choices at the time of adoption; later decisions and current source code can supersede earlier implementation details.

| Area                      | Selected decisions                                                                                                                                                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Project structure         | [Monorepo](adr/0001-monorepo-architecture.md), [code quality](adr/0005-code-quality-standards.md)                                                                                                                               |
| Persistence and API       | [Database access](adr/0007-database-access-strategy.md), [repository and service layers](adr/0010-repository-and-service-architecture.md), [OpenAPI](adr/0013-openapi-documentation.md)                                         |
| Security                  | [Authentication](adr/0015-authentication-architecture.md), [tokens and cookies](adr/0018-token-and-cookie-security.md), [refresh rotation](adr/0020-refresh-token-rotation.md)                                                  |
| Media                     | [Signed uploads](adr/0037-media-presigned-upload.md), [media processing](adr/0040-media-queue-processing-leases.md)                                                                                                             |
| Content                   | [Block registry](adr/0054-page-block-registry.md), [localization](adr/0062-localization-architecture.md), [atomic publication](adr/0073-atomic-revision-publication.md), [outbox](adr/0076-transactional-publication-outbox.md) |
| Discovery and submissions | [PostgreSQL search](adr/0098-postgresql-content-search.md), [private applications](adr/0107-private-job-applications.md), [email outbox](adr/0109-transactional-email-outbox.md)                                                |
| Public site               | [Legal and consent contracts](adr/0118-legal-consent-public-configuration-contracts.md), [SEO and rendering](adr/0123-public-seo-rendering.md)                                                                                  |
| Delivery                  | [Production and recovery boundaries](adr/0124-production-delivery-and-recovery.md)                                                                                                                                              |

Browse the [complete architecture decision records](adr/) for detailed rationale. Start with the [system architecture](system-architecture.md) for the current design.
