# System architecture

Corporate Web is a modular monolith with separately deployed frontends and background processors, not a set of independent domain microservices. The workspace contracts provide runtime validation and TypeScript types across application boundaries.

## Runtime topology

```mermaid
flowchart TD
    B[Browser] --> N[Nginx edge / production]
    N --> W[Next.js public web]
    N --> A[Admin static UI]
    A -->|Same-origin API via edge| N
    N -->|Admin API routes| E[Express API]
    W -->|Server-side public API and proxy handlers| E
    E --> P[(PostgreSQL)]
    E --> R[(Redis)]
    E --> S[Private HTTPS S3 bucket]
    B -->|Signed upload only| S
    R --> Q[System worker]
    R --> M[Media worker]
    R --> U[Publication worker]
    M --> P
    M --> S
    U --> P
    U --> R
```

Local development replaces Nginx with the Vite dev proxy and Next.js dev server; SeaweedFS and Mailpit run in local Compose. The email worker is a separate optional API entrypoint, not an enabled production service in the current Compose. See [production infrastructure](production-infrastructure.md) for exact networks, routing, ports and TLS prerequisites.

## Backend boundaries

- HTTP routes, middleware and shared request/response contracts define validation and authentication boundaries.
- Services implement domain workflows; repositories encapsulate database access. PostgreSQL and Prisma migrations define the persistent model.
- Redis supports authentication rate limits, background queues and operational caching. It is not the authoritative source of published page or blog revisions.
- S3 stores media and private application documents; DB metadata and media references control lifecycle and authorized delivery.

## Editorial flow

```mermaid
flowchart LR
    D[Draft revision] --> R[Review]
    R --> A[Approval]
    A --> P[Atomic publication]
    A --> S[Schedule]
    S --> O[Transactional outbox]
    O --> Q[BullMQ execution]
    Q --> P
    P --> V[Published locale content]
    V --> W[Public website]
    D --> T[Scoped preview token]
    T --> X[Secure draft preview]
```

This is a simplified successful path, not the full revision state machine. Validation, optimistic locking, retry, cancellation, archiving, unpublishing and rollback are covered by [revision publishing decisions](adr/0073-atomic-revision-publication.md). Corporate records can be imported as independent bilingual snapshots; published pages do not read draft corporate tables directly. Blog publication has its own revision and locale projection.

## Trust boundaries

The admin UI is not an authorization boundary on its own. Protected API routes check session and permission state. Cookie-backed auth mutations use trusted Origin and CSRF validation; access JWTs and rotating opaque refresh credentials have separate lifetimes. Public reads use published projections. Preview tokens, private documents and media keys are not public content. Logs and demo data must exclude secrets and personal data.

## Delivery

The production topology uses separate application images, an HTTPS reverse proxy and private data services. See [production infrastructure](production-infrastructure.md) and [operations](production-operations.md) for configuration and recovery.

See [ERD](database/erd.md), [API guide](api/openapi-guide.md) and [ADR index](architecture-decisions.md).
