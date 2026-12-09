BEGIN;

CREATE TYPE "page_block_type" AS ENUM (
  'HERO', 'RICH_TEXT', 'IMAGE', 'GALLERY', 'FEATURES', 'CTA', 'FAQ', 'STATISTICS', 'SPACER'
);

CREATE TABLE "page_blocks" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "page_id" UUID NOT NULL,
  "type" "page_block_type" NOT NULL,
  "position" INTEGER NOT NULL,
  "schema_version" SMALLINT NOT NULL DEFAULT 1,
  "data" JSONB NOT NULL,
  "is_enabled" BOOLEAN NOT NULL DEFAULT TRUE,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "page_blocks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fk_page_blocks_page" FOREIGN KEY ("page_id") REFERENCES "pages"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ck_page_blocks_position" CHECK ("position" >= 0),
  CONSTRAINT "ck_page_blocks_schema_version" CHECK ("schema_version" >= 1),
  CONSTRAINT "ck_page_blocks_data_object" CHECK (jsonb_typeof("data") = 'object'),
  CONSTRAINT "ck_page_blocks_data_size" CHECK (octet_length("data"::text) <= 65536)
);

CREATE UNIQUE INDEX "uq_page_blocks_page_position" ON "page_blocks"("page_id", "position");

COMMIT;
