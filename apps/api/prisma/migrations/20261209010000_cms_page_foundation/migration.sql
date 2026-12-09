BEGIN;

CREATE TYPE "page_status" AS ENUM ('DRAFT', 'PUBLISHED');

CREATE TABLE "pages" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "title" VARCHAR(255) NOT NULL,
  "slug" VARCHAR(150) NOT NULL,
  "body" TEXT NOT NULL DEFAULT '',
  "status" "page_status" NOT NULL DEFAULT 'DRAFT',
  "seo_title" VARCHAR(255),
  "seo_description" VARCHAR(500),
  "created_by_id" UUID,
  "updated_by_id" UUID,
  "published_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "pages_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fk_pages_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "fk_pages_updated_by" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "ck_pages_title" CHECK ("title" ~ '[^[:space:]]'),
  CONSTRAINT "ck_pages_slug" CHECK ("slug" COLLATE "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND "slug" COLLATE "C" !~ '[^a-z0-9-]'),
  CONSTRAINT "ck_pages_body" CHECK (char_length("body") <= 100000),
  CONSTRAINT "ck_pages_publication" CHECK (("status" = 'PUBLISHED') = ("published_at" IS NOT NULL))
);

CREATE UNIQUE INDEX "uq_pages_slug" ON "pages"("slug");
CREATE INDEX "idx_pages_status_updated" ON "pages"("status", "updated_at", "id");
CREATE INDEX "idx_pages_created" ON "pages"("created_at", "id");
CREATE INDEX "idx_pages_created_by" ON "pages"("created_by_id");
CREATE INDEX "idx_pages_updated_by" ON "pages"("updated_by_id");

COMMIT;
