BEGIN;
SET LOCAL lock_timeout = '10s';
LOCK TABLE page_revisions, publication_events IN SHARE ROW EXCLUSIVE MODE;
ALTER TYPE publication_event_action ADD VALUE 'RESTORE_DRAFT';
ALTER TYPE publication_event_action ADD VALUE 'ARCHIVE_DRAFT';
ALTER TYPE publication_event_action ADD VALUE 'UNPUBLISH';
ALTER TABLE page_revisions ADD COLUMN archived_at TIMESTAMPTZ(3);
ALTER TABLE page_revisions ADD CONSTRAINT ck_page_revisions_archived CHECK (
  archived_at IS NULL OR (NOT legacy_baseline AND state = 'DRAFT')
);
-- An archived draft is terminal; archiving does not edit the snapshot.
CREATE FUNCTION guard_revision_archive() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.archived_at IS NOT NULL THEN
      RAISE EXCEPTION 'New revision cannot be archived' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Archived revision is immutable' USING ERRCODE = '23514';
  END IF;
  IF NEW.archived_at IS NOT NULL AND (
    OLD.legacy_baseline OR OLD.state <> 'DRAFT' OR NEW.state <> 'DRAFT'
    OR NEW.snapshot IS DISTINCT FROM OLD.snapshot
    OR NEW.snapshot_version IS DISTINCT FROM OLD.snapshot_version
  ) THEN
    RAISE EXCEPTION 'Only an unchanged working draft can be archived' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_revision_archive BEFORE INSERT OR UPDATE ON page_revisions
FOR EACH ROW EXECUTE FUNCTION guard_revision_archive();
-- Compare action as text: new enum labels cannot be cast to the enum until commit.
ALTER TABLE publication_events DROP CONSTRAINT ck_publication_events_transition;
ALTER TABLE publication_events ADD CONSTRAINT ck_publication_events_transition CHECK ((CASE action::text
    WHEN 'IMPORT_BASELINE' THEN from_state IS NULL AND actor_id IS NULL AND to_state IN ('DRAFT', 'PUBLISHED')
    WHEN 'SUBMIT_FOR_REVIEW' THEN from_state = 'DRAFT' AND to_state = 'IN_REVIEW'
    WHEN 'APPROVE' THEN from_state = 'IN_REVIEW' AND to_state = 'APPROVED'
    WHEN 'REQUEST_CHANGES' THEN from_state = 'IN_REVIEW' AND to_state = 'DRAFT'
    WHEN 'WITHDRAW_REVIEW' THEN from_state = 'IN_REVIEW' AND to_state = 'DRAFT'
    WHEN 'REOPEN' THEN from_state = 'APPROVED' AND to_state = 'DRAFT'
    WHEN 'SCHEDULE' THEN from_state = 'APPROVED' AND to_state = 'SCHEDULED'
    WHEN 'PUBLISH_NOW' THEN from_state = 'APPROVED' AND to_state = 'PUBLISHED'
    WHEN 'CANCEL_SCHEDULE' THEN from_state = 'SCHEDULED' AND to_state = 'APPROVED'
    WHEN 'EXECUTE_SCHEDULE' THEN from_state = 'SCHEDULED' AND to_state = 'PUBLISHED'
    WHEN 'RESTORE_DRAFT' THEN from_state IS NULL AND to_state = 'DRAFT' AND revision_version IS NULL AND note IS NOT NULL
    WHEN 'ARCHIVE_DRAFT' THEN from_state = 'DRAFT' AND to_state = 'DRAFT' AND revision_version IS NOT NULL AND note IS NOT NULL
    WHEN 'UNPUBLISH' THEN from_state = 'PUBLISHED' AND to_state = 'PUBLISHED' AND revision_version IS NOT NULL AND note IS NOT NULL
    ELSE FALSE
  END) IS TRUE);
COMMIT;
