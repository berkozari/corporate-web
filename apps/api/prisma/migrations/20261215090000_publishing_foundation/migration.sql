BEGIN;

-- Run with legacy writers stopped. Fail instead of waiting indefinitely.
SET LOCAL lock_timeout = '10s';
LOCK TABLE pages, page_translations, page_blocks, page_block_translations,
  media_references IN SHARE ROW EXCLUSIVE MODE;

CREATE TYPE revision_state AS ENUM ('DRAFT', 'IN_REVIEW', 'APPROVED', 'SCHEDULED', 'PUBLISHED');
CREATE TYPE publication_event_action AS ENUM (
  'IMPORT_BASELINE', 'SUBMIT_FOR_REVIEW', 'APPROVE', 'REQUEST_CHANGES',
  'WITHDRAW_REVIEW', 'REOPEN', 'SCHEDULE', 'PUBLISH_NOW', 'CANCEL_SCHEDULE', 'EXECUTE_SCHEDULE'
);

CREATE TABLE page_revisions (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  page_id UUID NOT NULL,
  number INTEGER NOT NULL,
  state revision_state NOT NULL DEFAULT 'DRAFT',
  snapshot_version SMALLINT NOT NULL DEFAULT 1,
  snapshot JSONB NOT NULL,
  legacy_baseline BOOLEAN NOT NULL DEFAULT FALSE,
  source_updated_at TIMESTAMPTZ(3),
  scheduled_at TIMESTAMPTZ(3),
  published_at TIMESTAMPTZ(3),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT page_revisions_pkey PRIMARY KEY (id),
  CONSTRAINT fk_page_revisions_page FOREIGN KEY (page_id) REFERENCES pages(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT ck_page_revisions_number CHECK (number > 0),
  CONSTRAINT ck_page_revisions_version CHECK (snapshot_version = 1),
  CONSTRAINT ck_page_revisions_snapshot CHECK ((
    jsonb_typeof(snapshot) = 'object'
    AND jsonb_typeof(snapshot->'page') = 'object'
    AND jsonb_typeof(snapshot->'page'->'title') = 'string'
    AND jsonb_typeof(snapshot->'page'->'slug') = 'string'
    AND jsonb_typeof(snapshot->'page'->'body') = 'string'
    AND jsonb_typeof(snapshot->'translations') = 'array'
    AND jsonb_typeof(snapshot->'blocks') = 'array'
    AND jsonb_typeof(snapshot->'mediaReferences') = 'array'
  ) IS TRUE),
  CONSTRAINT ck_page_revisions_scheduled CHECK ((state = 'SCHEDULED') = (scheduled_at IS NOT NULL)),
  CONSTRAINT ck_page_revisions_published CHECK ((state = 'PUBLISHED') = (published_at IS NOT NULL)),
  CONSTRAINT ck_page_revisions_baseline CHECK (
    (legacy_baseline AND number = 1 AND source_updated_at IS NOT NULL AND state IN ('DRAFT', 'PUBLISHED'))
    OR (NOT legacy_baseline AND source_updated_at IS NULL)
  )
);
CREATE UNIQUE INDEX uq_page_revisions_page_number ON page_revisions(page_id, number);
CREATE INDEX idx_page_revisions_schedule ON page_revisions(state, scheduled_at, id);

CREATE TABLE publication_events (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  revision_id UUID NOT NULL,
  actor_id UUID,
  action publication_event_action NOT NULL,
  from_state revision_state,
  to_state revision_state NOT NULL,
  note VARCHAR(500),
  occurred_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT publication_events_pkey PRIMARY KEY (id),
  CONSTRAINT fk_publication_events_revision FOREIGN KEY (revision_id) REFERENCES page_revisions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_publication_events_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT ck_publication_events_transition CHECK ((CASE action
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
    ELSE FALSE
  END) IS TRUE)
);
CREATE INDEX idx_publication_events_revision_time ON publication_events(revision_id, occurred_at, id);
CREATE INDEX idx_publication_events_actor ON publication_events(actor_id);

-- Import a point-in-time baseline, not a new editorial approval.
-- Missing translations and disabled blocks are preserved, not repaired.
INSERT INTO page_revisions (page_id, number, state, snapshot, legacy_baseline, source_updated_at, published_at, updated_at)
SELECT p.id, 1, p.status::text::revision_state,
  jsonb_build_object(
    'page', jsonb_build_object('title', p.title, 'slug', p.slug, 'body', p.body,
      'seoTitle', p.seo_title, 'seoDescription', p.seo_description),
    'translations', COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'locale', t.locale, 'title', t.title, 'slug', t.slug, 'body', t.body,
      'seoTitle', t.seo_title, 'seoDescription', t.seo_description) ORDER BY t.locale)
      FROM page_translations t WHERE t.page_id = p.id), '[]'::jsonb),
    'blocks', COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'sourceBlockId', b.id, 'type', b.type, 'position', b.position,
      'schemaVersion', b.schema_version, 'data', b.data, 'isEnabled', b.is_enabled,
      'translations', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'locale', bt.locale, 'schemaVersion', bt.schema_version, 'data', bt.data) ORDER BY bt.locale)
        FROM page_block_translations bt WHERE bt.block_id = b.id), '[]'::jsonb)) ORDER BY b.position, b.id)
      FROM page_blocks b WHERE b.page_id = p.id), '[]'::jsonb),
    'mediaReferences', COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'ownerKey', m.owner_key, 'mediaAssetId', m.media_asset_id) ORDER BY m.owner_key, m.media_asset_id)
      FROM media_references m WHERE m.owner_key LIKE 'page:' || p.id::text || ':%'), '[]'::jsonb)
  ), TRUE, p.updated_at, p.published_at, CURRENT_TIMESTAMP
FROM pages p;

INSERT INTO publication_events (revision_id, action, from_state, to_state)
SELECT id, 'IMPORT_BASELINE', NULL, state FROM page_revisions WHERE legacy_baseline;

-- Enforce lifecycle rules for new writes. State-changing actions also need service-level
-- permissions, readiness, locking and events, introduced in subsequent tasks.
CREATE FUNCTION guard_page_revision_write() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.legacy_baseline OR NEW.state <> 'DRAFT' THEN
      RAISE EXCEPTION 'New revisions must start as non-baseline drafts' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.legacy_baseline OR OLD.state = 'PUBLISHED' THEN
    RAISE EXCEPTION 'Baseline and published revisions cannot be updated' USING ERRCODE = '23514';
  END IF;
  IF (NEW.id, NEW.page_id, NEW.number, NEW.legacy_baseline, NEW.source_updated_at, NEW.created_at)
      IS DISTINCT FROM (OLD.id, OLD.page_id, OLD.number, OLD.legacy_baseline, OLD.source_updated_at, OLD.created_at) THEN
    RAISE EXCEPTION 'Revision identity cannot change' USING ERRCODE = '23514';
  END IF;
  IF (OLD.state <> 'DRAFT' OR NEW.state <> 'DRAFT') AND
     (NEW.snapshot, NEW.snapshot_version) IS DISTINCT FROM (OLD.snapshot, OLD.snapshot_version) THEN
    RAISE EXCEPTION 'Only a draft can change content' USING ERRCODE = '23514';
  END IF;
  IF NEW.state IS DISTINCT FROM OLD.state AND NOT (
    (OLD.state = 'DRAFT' AND NEW.state = 'IN_REVIEW') OR
    (OLD.state = 'IN_REVIEW' AND NEW.state IN ('DRAFT', 'APPROVED')) OR
    (OLD.state = 'APPROVED' AND NEW.state IN ('DRAFT', 'SCHEDULED', 'PUBLISHED')) OR
    (OLD.state = 'SCHEDULED' AND NEW.state IN ('APPROVED', 'PUBLISHED'))
  ) THEN
    RAISE EXCEPTION 'Invalid revision state transition' USING ERRCODE = '23514';
  END IF;
  IF OLD.state = 'SCHEDULED' AND NEW.state = 'SCHEDULED' AND NEW.scheduled_at IS DISTINCT FROM OLD.scheduled_at THEN
    RAISE EXCEPTION 'Cancel schedule before changing its timestamp' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_page_revision_write BEFORE INSERT OR UPDATE ON page_revisions
FOR EACH ROW EXECUTE FUNCTION guard_page_revision_write();

COMMIT;
