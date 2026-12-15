BEGIN;
SET LOCAL lock_timeout = '10s';
CREATE TABLE page_preview_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  revision_id UUID NOT NULL,
  token_hash VARCHAR(64) NOT NULL,
  revision_version INTEGER NOT NULL,
  locale VARCHAR(2) NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMPTZ(3) NOT NULL,
  revoked_at TIMESTAMPTZ(3),
  CONSTRAINT fk_page_preview_tokens_revision FOREIGN KEY (revision_id) REFERENCES page_revisions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT ck_page_preview_tokens_hash CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  CONSTRAINT ck_page_preview_tokens_version CHECK (revision_version >= 0),
  CONSTRAINT ck_page_preview_tokens_locale CHECK (locale IN ('en', 'tr')),
  CONSTRAINT ck_page_preview_tokens_expiry CHECK (expires_at > created_at AND expires_at <= created_at + INTERVAL '15 minutes'),
  CONSTRAINT ck_page_preview_tokens_revocation CHECK (revoked_at IS NULL OR revoked_at >= created_at)
);
CREATE UNIQUE INDEX uq_page_preview_tokens_hash ON page_preview_tokens(token_hash);
CREATE INDEX idx_page_preview_tokens_revision_expiry ON page_preview_tokens(revision_id, expires_at);
COMMIT;
