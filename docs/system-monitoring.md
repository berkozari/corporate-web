# System monitoring (CORP-015.9)

Administrator-only GET `/api/v1/admin/monitoring`, Admin `/monitoring`. Read-only, private no-store response; no job data, raw exceptions, IPs, credentials or personal fields. Existing readiness checks remain unchanged. A Redis-independent per-process global limiter permits 120 authenticated requests/minute; 10-second shared single-flight snapshot cache and bounded probes limit dependency load. The endpoint still requires successful session authentication; it is not an external uptime monitor. If authentication or API fails, the UI shows an error, not fabricated healthy metrics.

## Queue and failure semantics

The API uses its configured REDIS_URL for all four queues. System queue prefix defaults to `corporate-web`; set API `MONITORING_SYSTEM_QUEUE_PREFIX` to the system worker's `QUEUE_PREFIX` if customized. The system worker must use the same Redis instance/database as API; otherwise its observations are not meaningful. Media, publication and email use BullMQ's default `bull` prefix. Worker counts indicate detected queue connections only; zero does not distinguish stopped workers from misconfiguration or unsupported discovery. Null represents unavailable data, not zero. BullMQ retained counts are not lifetime counts because completed and failed jobs may be removed. No job is enqueued, retried, paused or deleted by monitoring.

PostgreSQL counts current FAILED media assets, FAILED and UNCERTAIN email outbox entries and blocked PENDING/DISPATCHED publication outbox entries. These complement queue counts; they are not historical incidents. The API process counts finished HTTP responses and 4xx/5xx statuses since restart, plus uptime and memory. No persistence, cross-instance aggregation, alert delivery, external uptime checks or centralized error tracking is implemented here. Existing structured logs remain the source of error detail. Manual refresh is limited by cache TTL.

BullMQ v6 no longer exposes paused as a separate job state. Jobs waiting in a paused queue are represented by the waiting count. Monitoring therefore does not expose a separate paused
job counter.

## Validation

Start API and Redis/PostgreSQL, and the existing system/media/publication/email worker processes as appropriate. Open Admin Monitoring as ADMIN. Check that starting/stopping an optional worker changes detected count after the cache expires. Do not stop shared infrastructure or process real failed jobs merely to test. Use an isolated development environment for dependency outage tests; a Redis outage may also prevent session refresh or login. Confirm UI displays unavailable rather than zero when probes fail and that EDITOR/AUTHOR cannot open the page or endpoint. Check existing public site, analytics, and audit routes. No migration or new dependency is required.
