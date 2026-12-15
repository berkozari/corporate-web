BEGIN;
SET LOCAL lock_timeout = '10s';
CREATE TYPE "PublicationOutboxStatus" AS ENUM ('PENDING', 'DISPATCHED', 'CANCELLED', 'COMPLETED');
CREATE TABLE publication_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  revision_id UUID NOT NULL,
  revision_version INTEGER NOT NULL,
  scheduled_at TIMESTAMPTZ(3) NOT NULL,
  status "PublicationOutboxStatus" NOT NULL DEFAULT 'PENDING',
  next_attempt_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  failure_count INTEGER NOT NULL DEFAULT 0,
  lease_token UUID,
  lease_until TIMESTAMPTZ(3),
  last_dispatched_at TIMESTAMPTZ(3),
  last_error_code VARCHAR(40),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_publication_outbox_revision FOREIGN KEY (revision_id) REFERENCES page_revisions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT ck_publication_outbox_version CHECK (revision_version > 0),
  CONSTRAINT ck_publication_outbox_attempts CHECK (attempt_count >= 0 AND failure_count >= 0 AND failure_count <= attempt_count),
  CONSTRAINT ck_publication_outbox_lease CHECK ((lease_token IS NULL) = (lease_until IS NULL)),
  CONSTRAINT ck_publication_outbox_terminal CHECK (status NOT IN ('CANCELLED', 'COMPLETED') OR lease_token IS NULL)
);
CREATE UNIQUE INDEX uq_publication_outbox_generation ON publication_outbox(revision_id, revision_version);
CREATE INDEX idx_publication_outbox_dispatch ON publication_outbox(status, next_attempt_at, id);
-- Preserve schedules created before deployment of the outbox.
INSERT INTO publication_outbox (revision_id, revision_version, scheduled_at, next_attempt_at)
SELECT id, lock_version, scheduled_at, GREATEST(CURRENT_TIMESTAMP, scheduled_at - INTERVAL '24 hours')
FROM page_revisions WHERE state = 'SCHEDULED' AND NOT legacy_baseline;
COMMIT;
