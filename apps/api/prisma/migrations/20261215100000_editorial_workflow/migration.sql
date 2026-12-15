BEGIN;
SET LOCAL lock_timeout = '10s';
ALTER TABLE page_revisions ADD COLUMN lock_version INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN base_legacy_hash VARCHAR(64), ADD COLUMN created_by_id UUID;
ALTER TABLE page_revisions ADD CONSTRAINT ck_page_revisions_lock_version CHECK (lock_version >= 0),
  ADD CONSTRAINT ck_page_revisions_base_hash CHECK (base_legacy_hash IS NULL OR base_legacy_hash ~ '^[a-f0-9]{64}$'),
  ADD CONSTRAINT fk_page_revisions_created_by FOREIGN KEY (created_by_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX idx_page_revisions_created_by ON page_revisions(created_by_id);
ALTER TABLE publication_events ADD COLUMN revision_version INTEGER;
ALTER TABLE publication_events ADD CONSTRAINT ck_publication_events_revision_version CHECK (revision_version IS NULL OR revision_version > 0);
CREATE INDEX idx_publication_events_revision_version ON publication_events(revision_id, revision_version);
CREATE FUNCTION guard_revision_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.lock_version <> 0 THEN
      RAISE EXCEPTION 'New revision version must be zero' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.base_legacy_hash IS DISTINCT FROM OLD.base_legacy_hash OR NEW.created_by_id IS DISTINCT FROM OLD.created_by_id THEN
    RAISE EXCEPTION 'Revision origin cannot change' USING ERRCODE = '23514';
  END IF;
  IF NEW.lock_version <> OLD.lock_version + 1 THEN
    RAISE EXCEPTION 'Revision version must advance exactly once' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_revision_version BEFORE INSERT OR UPDATE ON page_revisions
FOR EACH ROW EXECUTE FUNCTION guard_revision_version();
COMMIT;
