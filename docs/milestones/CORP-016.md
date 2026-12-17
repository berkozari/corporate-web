# CORP-016 — Security & Performance

Status: implementation packages A–E prepared; final local measurements, registry audit and CI validation pending.

## Package inventory

| Package | Scope                                                                                                |
| ------- | ---------------------------------------------------------------------------------------------------- |
| A       | Threat model, application boundaries, safe HTTP logging, authorization and retention guards          |
| B       | Public security headers, CORS, explicit trusted proxy configuration and Redis rate-limit concurrency |
| C       | Narrow consent projection, locale query predicate, query-plan comparison and queue observation cache |
| D       | Image loading priority, focus management, control size and frontend asset inventory                  |
| E       | Local performance benchmark, Lighthouse budget checker, final regression and CI integration          |

See `security-application-audit.md`, `security-infrastructure-audit.md`, `database-cache-performance.md` and `frontend-performance-accessibility.md` in the parent directory for source-level findings and limitations.

## Local verification

Run from the repository root against isolated local development/test services. Do not point a local port at production or use production data. The installer does not run tests, install dependencies, change the database or perform retention apply.

```bash
pnpm verify:corp-016 && pnpm verify:corp-015 && pnpm docs:check && pnpm verify && git diff --check
```

```bash
pnpm db:env:verify
pnpm smoke:auth-hardening
pnpm analytics:smoke:report
pnpm analytics:smoke:retention
pnpm monitoring:smoke:cache
pnpm monitoring:smoke:runtime
pnpm analytics:inspect:plans
pnpm frontend:inspect:build
```

Record the query-plan result parity, planning/execution time, buffer reads and index usage. Small data sets are not representative of production cardinality. Do not infer a speedup from a single run or add indexes without representative evidence. The build inventory measures uncompressed assets, not transferred bytes per page.

## Bounded API benchmark

Start the built API with isolated local PostgreSQL and Redis. Confirm the URL points to that API. Run:

```bash
LOCAL_BENCHMARK_CONFIRMED=true BENCHMARK_API_ORIGIN=http://127.0.0.1:4000 \
  node scripts/benchmark-local-api.mjs > "$HOME/Downloads/corp-016-api-benchmark.json"
```

The fixed read-only routes cover liveness, English public site configuration, blog list and job openings list. Defaults: 30 measured requests and two warmups per route, concurrency 3. Samples are bounded to 60 and concurrency to 5; no redirects, credentials, mutations or limiter bypasses. The benchmark consumes ordinary public rate-limit quota. A 10-second timeout bounds each request. Do not run repeated benchmarks against a shared environment.

Percentiles use nearest rank on successful HTTP 200 responses only; report error rate, status distribution, warmup failures and successful responses per second alongside them. Timings include response body download. A single local run with few samples is not load capacity, p99 SLA or a representative production baseline. Any non-200 or transport error fails the run; no latency gate is imposed until a representative baseline exists. CI uses six samples and concurrency two; only status success is gated.

## Lighthouse acceptance

Use a fresh Chrome profile without extensions, production builds and a consistent Lighthouse version/throttling configuration. Collect Desktop and Mobile reports for EN/TR home, a published CMS detail, blog list/detail, career list/detail and contact form; also collect authenticated Admin dashboard and an Admin content/analytics screen. Use synthetic fixtures, no personal data; do not collect draft-preview reports containing tokens. Confirm the actual audited route, since a login redirect is not an authenticated Admin measurement. For authenticated SPA pages, navigate and sign in before running Lighthouse; if navigation mode loses authentication, record that limitation rather than reporting a login audit as a dashboard result.

Use the mode that corresponds to the intended indexing policy:

```bash
pnpm frontend:verify:lighthouse public-indexing /path/to/indexable-public.json
pnpm frontend:verify:lighthouse public-noindex /path/to/contact.json
pnpm frontend:verify:lighthouse admin /path/to/admin.json
```

Pass multiple JSON filenames in one invocation if they share the same mode. Temporarily enable indexing only on isolated loopback for indexable public pages; stop that server after the audit and preserve default indexing safeguards. Use `public-noindex` only for deliberately non-indexable pages or disabled indexing; that mode does not validate SEO score. An indexing-disabled run is not a substitute for an indexing-enabled SEO run.

Budgets: Performance >= 90, Accessibility >= 95, Best Practices >= 95, SEO >= 95 for indexable public pages only, LCP <= 2500 ms, CLS <= 0.1. The checker also rejects redirect mismatches, missing required measurements, obvious development/extension requests and Lighthouse runtime errors. It checks individual supplied reports, not matrix completeness. TBT is reported, not equivalent to INP. Field CWV (including INP at p75) require representative real-user data. Lighthouse and selected manual checks do not certify WCAG 2.2 AA.

## Dependency audit

Use the configured registry and lockfile. Review direct, transitive, production and development findings; record advisory, affected versions, reachability, severity and remediation. Registry/network errors are not a clean result.

```bash
pnpm audit --json > "$HOME/Downloads/corp-016-dependency-audit.json"
pnpm audit --audit-level high
```

Do not run automated fixes or overrides without reviewing dependency changes. High/critical findings must be remediated or explicitly risk-reviewed before milestone closure. The live registry check is a manual release gate, not a deterministic CI assertion. CI runs A–E regression, real Redis cache smoke and the bounded API status benchmark in the existing required Navigation & Site Runtime job.

## Final evidence (pending)

| Evidence                                             | Status                   |
| ---------------------------------------------------- | ------------------------ |
| Local A–E regression and full workspace verification | Pending final run        |
| Query plan measurements and build inventory          | Pending recorded values  |
| API latency, throughput and error rate               | Pending                  |
| Public and Admin Lighthouse reports                  | Pending                  |
| Dependency audit                                     | Pending                  |
| Manual browser/accessibility acceptance              | Pending recorded results |
| GitHub Actions Quality Gate                          | Pending PR               |

## Remaining limitations

Static CSP is a baseline, not a restrictive script policy. Deployment TLS, ingress and trusted proxy configuration remain deployment-stage checks. Publication-aware media/content and consent remain uncached by the shared Redis cache; no new indices were introduced. Cache leases reduce duplicate queue probes but do not guarantee exactly-once execution. Operational snapshots and process-local counters are not historical monitoring. No production capacity claim, WCAG certification, field CWV claim or exhaustive penetration-test assurance is made.
