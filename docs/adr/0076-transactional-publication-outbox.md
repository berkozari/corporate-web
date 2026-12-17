# ADR-0076: Transactional publication outbox

## Status

Accepted.

## Decision

PostgreSQL stores one outbox row per scheduled revision generation. Schedule, event and outbox insertion commit together. Cancellation and successful execution mark that generation terminal in the same transaction. The additive migration backfills existing non-baseline scheduled revisions; it does not recreate Redis jobs.

A dispatcher claims at most 20 eligible rows in a single SQL statement using `FOR UPDATE SKIP LOCKED`, a fresh UUID lease token and a 60-second lease. No database transaction is held during Redis calls. Acknowledgement is fenced by the lease token, expiry and nonterminal status. Dispatch errors are represented by a fixed error code and bounded exponential retry (5 seconds to 5 minutes). The deterministic BullMQ job ID is unchanged. Successful dispatch is acknowledged as DISPATCHED, not published. Every 60 seconds a still-current dispatched generation becomes eligible for reconciliation again, including after Redis job loss. Failed BullMQ jobs are retained and not retried by the dispatcher if the job ID still exists. Actual publication remains guarded by the Page lock, revision version, database clock, actor and content validation.

The 24-hour dispatch horizon and 5-second worker polling interval are retained. Long pauses, outages or queue backlog can delay publication; this is at-least-once dispatch, not exactly-once job delivery. Terminal rows remain until their revision is deleted. Queue failure classification, execution recovery and operational monitoring are follow-up work (publication execution recovery). Stop all publishing processes before deploying this migration; do not run mixed old and new scheduling implementations.
