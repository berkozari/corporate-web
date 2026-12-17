# Infrastructure security and abuse protection

## Source findings and changes

- Existing API Helmet, development-only OpenAPI, exact CORS origin validation, cookie origin checks and Redis Lua counters are retained.
- CORS responses now vary by Origin even when no origin is present or an origin is denied. Origin-less requests do not receive credentialed CORS headers. CORS is not authentication or CSRF protection.
- The public Next.js website previously had no explicit global CSP in next.config.ts. A static-compatible baseline now restricts object-src, base-uri and frame-ancestors and adds nosniff, DENY and DNS prefetch control. This is not a full XSS CSP: no script-src, style-src or default-src is enforced. Next.js inline bootstrap and JSON-LD, static rendering and existing routes are preserved. A nonce-based policy changes rendering requirements; evaluate separately before production. Do not treat the baseline as a complete CSP assessment.
- Express previously always ignored forwarded addresses. This is safe by default but puts traffic behind a proxy into a shared IP quota. Optional TRUSTED_PROXY_IPS accepts only exact IPs for the immediate hop, not CIDRs, hostnames, broad trust or hop-count trust. Empty means false. Equivalent IPv4-mapped addresses are normalized without grouping IPv6 networks.

## Deployment boundary

Keep TRUSTED_PROXY_IPS empty during normal local development. Only configure it after confirming the API is reachable solely through an isolated reverse proxy, and that the proxy overwrites X-Forwarded-For with the actual socket client address (or a separately verified edge address), and overwrites X-Forwarded-Proto and X-Forwarded-Host. Never trust a public ingress, shared local process or a client-supplied header. The application trusts only the nearest forwarded hop; multi-hop or container addressing needs explicit deployment verification. The Next.js server-side public API proxy still intentionally does not relay visitor IPs; its requests share source-IP limits. Do not enable trust merely to avoid rate-limit errors.

Admin is a Vite SPA; production headers, TLS/HSTS and body/time limits for its serving host must be configured and tested at the actual ingress in production infrastructure. Do not use the Vite dev server as production ingress. API Helmet and per-route body limits remain in place; no global rate-limit policy or changes to existing quota thresholds are introduced. Production CORS_ORIGINS must be explicit HTTPS origins. Public web baseline does not set HSTS globally; terminate HTTPS and configure HSTS at the production edge after verification.

## Rate limiting

Existing Redis fixed-window Lua counters atomically update account, IP and route scopes, with bounded timeouts and fail-closed behavior on Redis failures. Existing IPv6 /64 grouping and HMAC keys are retained. The auth hardening smoke now also checks 12 concurrent calls across independent Redis clients against the same synthetic account: exactly 10 accepted and 2 limited. Synthetic keys expire automatically; use isolated local Redis, not production. Monitoring's process-local limiter remains an intentional exception for dependency failure visibility. No real user credentials, keys or raw IPs are persisted by the new tests beyond existing synthetic limiter HMAC keys.

## Validation

Run `pnpm verify:infrastructure-security`, `pnpm smoke:auth-hardening`, full workspace verification and browser checks on local services. Inspect actual public production response headers, login/refresh, admin access, public media, locale routing, forms and preview; verify CSP does not interfere with rendering. Reverse proxy integration, TLS, full script CSP and production topology remain unverified until deployment.
