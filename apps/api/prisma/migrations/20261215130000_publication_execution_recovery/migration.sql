BEGIN;
SET LOCAL lock_timeout = '10s';
ALTER TABLE publication_outbox
  ADD COLUMN execution_attempt_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN execution_last_attempt_at TIMESTAMPTZ(3),
  ADD COLUMN execution_blocked_at TIMESTAMPTZ(3),
  ADD COLUMN execution_error_code VARCHAR(40),
  ADD COLUMN execution_failure_kind VARCHAR(12),
  ADD CONSTRAINT ck_publication_execution_attempts CHECK (execution_attempt_count BETWEEN 0 AND 3),
  ADD CONSTRAINT ck_publication_execution_failure CHECK (
    (execution_error_code IS NULL) = (execution_failure_kind IS NULL)
    AND (execution_failure_kind IS NULL OR execution_failure_kind IN ('PERMANENT', 'TRANSIENT'))
    AND (execution_blocked_at IS NULL OR execution_error_code IS NOT NULL)
  ),
  ADD CONSTRAINT ck_publication_execution_lease CHECK (execution_blocked_at IS NULL OR lease_token IS NULL);
COMMIT;
