BEGIN;

CREATE TABLE "page_translations" (
  "page_id" UUID NOT NULL,
  "locale" VARCHAR(2) NOT NULL,
  "title" VARCHAR(255) NOT NULL,
  "slug" VARCHAR(150) NOT NULL,
  "body" TEXT NOT NULL DEFAULT '',
  "seo_title" VARCHAR(255),
  "seo_description" VARCHAR(500),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,

  CONSTRAINT "page_translations_pkey"
    PRIMARY KEY ("page_id", "locale"),

  CONSTRAINT "fk_page_translations_page"
    FOREIGN KEY ("page_id")
    REFERENCES "pages"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,

  CONSTRAINT "ck_page_translations_locale"
    CHECK ("locale" = 'tr'),

  CONSTRAINT "ck_page_translations_title"
    CHECK ("title" ~ '[^[:space:]]'),

  CONSTRAINT "ck_page_translations_slug"
    CHECK (
      "slug" COLLATE "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
      AND "slug" COLLATE "C" !~ '[^a-z0-9-]'
    ),

  CONSTRAINT "ck_page_translations_body"
    CHECK (char_length("body") <= 100000)
);

CREATE UNIQUE INDEX "uq_page_translations_locale_slug"
ON "page_translations" ("locale", "slug");

CREATE TABLE "page_block_translations" (
  "block_id" UUID NOT NULL,
  "locale" VARCHAR(2) NOT NULL,
  "schema_version" SMALLINT NOT NULL DEFAULT 1,
  "data" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,

  CONSTRAINT "page_block_translations_pkey"
    PRIMARY KEY ("block_id", "locale"),

  CONSTRAINT "fk_block_translations_block"
    FOREIGN KEY ("block_id")
    REFERENCES "page_blocks"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,

  CONSTRAINT "ck_block_translations_locale"
    CHECK ("locale" = 'tr'),

  CONSTRAINT "ck_block_translations_version"
    CHECK ("schema_version" >= 1),

  CONSTRAINT "ck_block_translations_data_object"
    CHECK (jsonb_typeof("data") = 'object'),

  CONSTRAINT "ck_block_translations_data_size"
    CHECK (octet_length("data"::text) <= 65536)
);

COMMIT;
