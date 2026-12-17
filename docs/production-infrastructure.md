# Production infrastructure

This is a single-host Docker deployment candidate, not a running production deployment. It is separate from `compose.yml` and the local API/worker environment files. Build and validate locally before provisioning production resources.

## Design and boundaries

- One multi-stage Dockerfile builds API, system worker, Next standalone web, static Admin, edge Nginx and a separate Prisma operations image. Runtime Node applications run as `node`; Admin Nginx runs as `nginx`. API and system worker install production packages in a separate stage, and the API image probes Argon2 and Sharp during its build. Next standalone includes public and static assets. The build needs registry access and Google Fonts (existing Next font imports).
- The Express API image also runs independent media and publication worker processes. The system worker alone does not process those queues. PostgreSQL and password-protected Redis use persistent volumes on an internal data network. Workers have process restart policies, not application-level readiness probes; monitor job processing separately.
- Only the edge publishes 80/443. The public and admin hosts use distinct HTTPS origins; the Admin API uses `/api/v1` on the admin host, preserving host-only Secure cookies and CSRF. The public host routes to Next, including its `/api/` proxies; raw `/api/v1/` is blocked there. The edge overwrites forwarded headers rather than appending untrusted client input. The API trusts only the edge's fixed address, `172.30.18.10`. Check for conflicts with `172.30.18.0/24` before deployment. This is a direct-to-edge design, not a CDN/load balancer trust configuration. Next server-to-server requests are not trusted as client-IP forwarders; public analytics can share a limiter identity. Assess this before public traffic.
- The existing local storage is SeaweedFS. The application requires HTTPS in production and signs browser-reachable URLs. Therefore production uses an externally provisioned private S3-compatible bucket and HTTPS origin, not a new local storage container or a relaxed storage schema. Ensure DNS and TLS are reachable from both containers and browsers; configure provider CORS for the exact admin HTTPS origin, signed PUT, required signed headers, and any response headers required by the client. Keep the bucket private and grant only the necessary bucket/object operations to dedicated credentials. No automatic bucket creation or live upload is attempted here. The local-only storage maintenance scripts are deliberately not reused for production.
- Site indexing, public submissions, email delivery/outbox/acknowledgments and automatic retention are disabled by default in this candidate. Enable them in a subsequent reviewed configuration change after real privacy notices, SMTP TLS settings and recipient policy have been provisioned; the current application already enforces SMTP/Mailpit separation. Mailpit is not part of the production stack. Provision DNS, certificates, storage and SMTP separately.
- TLS uses a host-provisioned certificate covering both hostnames (SAN) and matching key. HTTP redirects to HTTPS for configured hosts; unknown hosts are rejected. HSTS is enabled for known TLS hosts. Certificate renewal and proxy reload are operator responsibilities. This does not implement ACME automation. Nginx access logs are disabled to avoid recording URL/token details; errors can still contain request context and require restricted retention/access.
- Credentials are injected at runtime, not as Docker build arguments. `.env.production` must have owner-only permissions. This is host-managed environment secret handling, not a vault: privileged Docker administrators can inspect container environment and volumes. Never expose Docker daemon access or share raw `docker compose config` output. Tags are configurable within supported image families; image IDs and checksums are documented in the image artifact guide; registry signing and SBOM are separate concerns.

## Local validation (no production resources needed)

From repository root:

```bash
pnpm verify:production-config
pnpm production:config:check
pnpm production:build:check
```

The first command checks the production configuration. The second renders a synthetic production Compose model with `config --quiet`. The third builds images using the same synthetic settings in the separate project namespace `corporate-web-production-buildcheck`; it does not start services or modify the development DB. Image downloads, native prebuild availability, Next font retrieval and build compatibility are verified only by actual Docker builds. Use a local Docker context and a recent Compose v2 supporting `--wait` and `bind.create_host_path`. Do not launch the synthetic configuration. Docker build caches/images remain until explicitly managed; no automatic prune or volume deletion.

For a local application regression, keep the existing dev/test environments and run `pnpm verify`, `pnpm test:coverage:gate` after fresh coverage, and the existing E2E/infra tests when needed. Do not point dev smoke scripts at production.

## Production configuration

On the intended deployment host, from a clean reviewed checkout:

```bash
pnpm production:compose init
chmod 600 .env.production
```

`init` creates an ignored file with independent random 32-byte hex keys and refuses to overwrite an existing file. Edit it locally: replace both host placeholders, set the real HTTPS storage origin, bucket, region, credentials and addressing style. Choose supported image tags or verified digests. Keep secrets out of Git, logs, shell history, Docker build context, screenshots and reports. Do not use fixture values or copy development credentials. Provide `secrets/production/tls/fullchain.pem` and `secrets/production/tls/privkey.pem` on the Docker host, with restricted key permissions. The edge mounts that directory read-only; verify the certificate chain, SAN, expiry and key match separately. Run `pnpm production:compose config` and `pnpm production:compose build` to validate and build real-project images; neither starts the stack.

The wrapper accepts a fixed command set, ignores shell `COMPOSE_*` overrides and uses an explicit Compose file/project. It validates known fields without printing values and rejects fixture domains, invalid origins, duplicate secrets and unsafe image reference families. It cannot verify DNS ownership, credential entropy beyond format, cloud bucket permissions, real TLS validity or whether a remote Docker daemon is selected. Use a local context, dedicated server, restrictive firewall and secure secret storage.

For a fresh, intentionally provisioned production environment only, after the subsequent operational/release checks:

```bash
PRODUCTION_OPERATION_CONFIRMED=true pnpm production:compose migrate
PRODUCTION_OPERATION_CONFIRMED=true pnpm production:compose seed
PRODUCTION_OPERATION_CONFIRMED=true pnpm production:compose up
pnpm production:compose ps
```

Migration deploy and seed are explicit operations, not image build steps. `up` first checks TLS file presence and runs migration status using the operations image, then starts existing images and waits for Compose health. Before first login, use the existing secure stdin admin bootstrap procedure inside the operations image (no default administrator or password). See [operations and recovery](production-operations.md) for rollout and rollback. For an existing DB take a verified backup before migrating; a code rollback does not undo a schema migration. Do not use `down -v`, prune volumes or reset production data. The wrapper's `down` requires explicit confirmation and does not delete named volumes.

## Acceptance scope

Live startup, TLS, storage, SMTP and application readiness must be validated on the provisioned host.
