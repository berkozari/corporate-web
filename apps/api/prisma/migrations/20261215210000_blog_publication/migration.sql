BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE "blog_revisions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "post_id" UUID NOT NULL,
  "number" INTEGER NOT NULL,
  "state" VARCHAR(16) NOT NULL,
  "working_slot" INTEGER NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 0,
  "source_hash" VARCHAR(64) NOT NULL,
  "snapshot" JSONB NOT NULL,
  "created_by_id" UUID NOT NULL,
  "approved_by_id" UUID,
  "published_by_id" UUID,
  "withdrawn_by_id" UUID,
  "retired_by_id" UUID,
  "published_at" TIMESTAMPTZ(3),
  "retired_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "blog_revisions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fk_blog_revisions_post" FOREIGN KEY ("post_id") REFERENCES "blog_posts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ck_blog_revisions_state" CHECK (("state" IN ('IN_REVIEW','APPROVED') AND "working_slot" = 0) OR ("state" IN ('PUBLISHED','WITHDRAWN') AND "working_slot" = "number")),
  CONSTRAINT "ck_blog_revisions_version" CHECK ("number" > 0 AND "version" >= 0),
  CONSTRAINT "ck_blog_revisions_hash" CHECK ("source_hash" COLLATE "C" ~ '^[a-f0-9]{64}$'),
  CONSTRAINT "ck_blog_revisions_snapshot" CHECK (jsonb_typeof("snapshot") = 'object' AND octet_length("snapshot"::text) <= 1048576),
  CONSTRAINT "ck_blog_revisions_publication" CHECK (("state" = 'PUBLISHED') = ("published_at" IS NOT NULL AND "published_by_id" IS NOT NULL) AND (("retired_at" IS NULL AND "retired_by_id" IS NULL) OR ("state" = 'PUBLISHED' AND "retired_at" IS NOT NULL AND "retired_by_id" IS NOT NULL)))
);
CREATE UNIQUE INDEX "uq_blog_revisions_post_number" ON "blog_revisions" ("post_id", "number");
CREATE UNIQUE INDEX "uq_blog_revisions_post_slot" ON "blog_revisions" ("post_id", "working_slot");
CREATE UNIQUE INDEX "uq_blog_revisions_post_id" ON "blog_revisions" ("post_id", "id");

CREATE TABLE "blog_published_locales" (
  "post_id" UUID NOT NULL,
  "locale" VARCHAR(2) NOT NULL,
  "revision_id" UUID NOT NULL,
  "slug" VARCHAR(150) NOT NULL,
  "published_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "blog_published_locales_pkey" PRIMARY KEY ("post_id", "locale"),
  CONSTRAINT "fk_blog_published_locales_revision" FOREIGN KEY ("post_id", "revision_id") REFERENCES "blog_revisions"("post_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ck_blog_published_locales_locale" CHECK ("locale" IN ('en','tr')),
  CONSTRAINT "ck_blog_published_locales_slug" CHECK ("slug" COLLATE "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);
CREATE UNIQUE INDEX "uq_blog_published_locales_slug" ON "blog_published_locales" ("locale", "slug");
CREATE INDEX "idx_blog_published_locales_revision" ON "blog_published_locales" ("post_id", "revision_id");
CREATE INDEX "idx_blog_published_locales_listing" ON "blog_published_locales" ("locale", "published_at", "post_id");
COMMIT;
