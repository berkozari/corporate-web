# ADR-0038: Media Metadata and Lifecycle

## Status

Accepted

## Decision

- Validate metadata through strict schemas and allow explicit null to clear values.
- Update metadata only for uploaded, processing or ready assets.
- Claim and finish processing with state-conditional database updates.
- Preserve original content after a processing failure.
- Select at most 50 cleanup candidates per invocation after a ten-minute grace period following upload expiry.
- Persist the abandoned-upload DELETING claim before object deletion.
- Serialize cleanup with upload completion using PostgreSQL row locks.
- Mark abandoned records DELETED only after both object deletes succeed.
- Record staging cleanup completion in staging_cleaned_at.
- Only remove staging objects for verified uploads, including processing failures.
- Require explicit --apply and local development infrastructure for the maintenance command.

## Limitations

The cleanup command is manual, not scheduled. It reconciles only database-backed objects, including original objects left by failed upload completion transactions. It does not enumerate the bucket or remove objects without database records. A late in-flight PUT may outlive the grace period; a periodic storage inventory and additional upload ingress limits are still required before production. Storage and database operations are not atomic, so deletion must be idempotent and retryable. The processing methods are not yet connected to workers; crash recovery, job fencing and derivative cleanup are subsequent work. Metadata API authorization and public serialization are deferred to the media library API.
