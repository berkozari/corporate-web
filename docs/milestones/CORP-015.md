# CORP-015 — Analytics & Monitoring

## Deliverables

| Package | Scope                                                          | Validation                                               |
| ------- | -------------------------------------------------------------- | -------------------------------------------------------- |
| A       | Audit and analytics models, audit capture, RBAC and admin list | Local regression and browser acceptance reported passing |
| B       | Consent-aware page views and conversion signals                | Local regression and browser acceptance reported passing |
| C       | UTC reporting API and admin analytics                          | Local regression and browser acceptance reported passing |
| D       | Operational monitoring snapshot, process/queue metrics         | Local regression and browser acceptance reported passing |
| E       | Retention policy, guarded maintenance, tests and CI            | Pending local validation and CI                          |

## Architecture references

- [Audit foundation](../audit-analytics-foundation.md)
- [Privacy-aware collection](../privacy-aware-analytics.md)
- [Reporting](../analytics-reporting.md)
- [Monitoring](../system-monitoring.md)
- [Retention](../analytics-retention.md)

## Closure checklist

- [ ] Database migration status/diff and smoke tests pass.
- [ ] Targeted A–E regression, OpenAPI verification and full workspace verification pass.
- [ ] Retention dry-run reviewed; no real data deletion required for acceptance.
- [ ] Existing admin Audit Logs, Analytics and Monitoring remain accessible only to authorized roles.
- [ ] CI Navigation & Site Runtime and all required Quality Gate checks pass.
- [ ] PR reviewed and merged to main; working tree clean.

## Known boundaries

Audit capture is best-effort after HTTP response, not transactional or tamper-proof. Analytics are optional client signals, not authoritative transactions, and do not identify individual visitors. Reports are bounded, on-demand UTC aggregates of retained data. Monitoring is an instantaneous, per-process operational snapshot; it is not external uptime monitoring, centralized historical metrics or alerting. Retention is manual and local-only; production policy, legal holds, backup lifecycle and scheduling require explicit approval and deployment work.
