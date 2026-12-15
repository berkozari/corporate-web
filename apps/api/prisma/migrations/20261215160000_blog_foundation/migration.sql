BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE "blog_authors" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID,
  "display_name" VARCHAR(120) NOT NULL,
  "slug" VARCHAR(150) NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "blog_authors_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fk_blog_authors_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "ck_blog_authors_display_name" CHECK ("display_name" ~ '[^[:space:]]'),
  CONSTRAINT "ck_blog_authors_slug" CHECK ("slug" COLLATE "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND "slug" COLLATE "C" !~ '[^a-z0-9-]')
);
CREATE UNIQUE INDEX "uq_blog_authors_slug" ON "blog_authors" ("slug");
CREATE UNIQUE INDEX "uq_blog_authors_user_id" ON "blog_authors" ("user_id");
CREATE INDEX "idx_blog_authors_active_name_id" ON "blog_authors" ("is_active", "display_name", "id");

CREATE TABLE "blog_posts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "author_id" UUID NOT NULL,
  "title" VARCHAR(255) NOT NULL,
  "slug" VARCHAR(150) NOT NULL,
  "excerpt" VARCHAR(500) NOT NULL DEFAULT '',
  "body" JSONB NOT NULL DEFAULT '{"type":"doc","content":[]}'::jsonb,
  "seo_title" VARCHAR(255),
  "seo_description" VARCHAR(500),
  "is_featured" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "blog_posts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fk_blog_posts_author" FOREIGN KEY ("author_id") REFERENCES "blog_authors"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ck_blog_posts_title" CHECK ("title" ~ '[^[:space:]]'),
  CONSTRAINT "ck_blog_posts_slug" CHECK ("slug" COLLATE "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND "slug" COLLATE "C" !~ '[^a-z0-9-]'),
  CONSTRAINT "ck_blog_posts_body" CHECK ((jsonb_typeof("body") = 'object' AND "body" ->> 'type' = 'doc' AND jsonb_typeof("body" -> 'content') = 'array') IS TRUE AND octet_length("body"::text) <= 524288)
);
CREATE UNIQUE INDEX "uq_blog_posts_slug" ON "blog_posts" ("slug");
CREATE INDEX "idx_blog_posts_author_id" ON "blog_posts" ("author_id");
CREATE INDEX "idx_blog_posts_updated_at_id" ON "blog_posts" ("updated_at", "id");
CREATE INDEX "idx_blog_posts_featured_updated_id" ON "blog_posts" ("is_featured", "updated_at", "id");

CREATE TABLE "blog_post_translations" (
  "post_id" UUID NOT NULL,
  "locale" VARCHAR(2) NOT NULL,
  "title" VARCHAR(255) NOT NULL,
  "slug" VARCHAR(150) NOT NULL,
  "excerpt" VARCHAR(500) NOT NULL DEFAULT '',
  "body" JSONB NOT NULL DEFAULT '{"type":"doc","content":[]}'::jsonb,
  "seo_title" VARCHAR(255),
  "seo_description" VARCHAR(500),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "blog_post_translations_pkey" PRIMARY KEY ("post_id", "locale"),
  CONSTRAINT "fk_blog_post_translations_owner" FOREIGN KEY ("post_id") REFERENCES "blog_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ck_blog_post_translations_locale" CHECK ("locale" = 'tr'),
  CONSTRAINT "ck_blog_post_translations_title" CHECK ("title" ~ '[^[:space:]]'),
  CONSTRAINT "ck_blog_post_translations_slug" CHECK ("slug" COLLATE "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND "slug" COLLATE "C" !~ '[^a-z0-9-]'),
  CONSTRAINT "ck_blog_post_translations_body" CHECK ((jsonb_typeof("body") = 'object' AND "body" ->> 'type' = 'doc' AND jsonb_typeof("body" -> 'content') = 'array') IS TRUE AND octet_length("body"::text) <= 524288)
);
CREATE UNIQUE INDEX "uq_blog_post_translations_locale_slug" ON "blog_post_translations" ("locale", "slug");

CREATE TABLE "blog_categories" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "name" VARCHAR(255) NOT NULL,
  "slug" VARCHAR(150) NOT NULL,
  "description" VARCHAR(500) NOT NULL DEFAULT '',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "blog_categories_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_blog_categories_name" CHECK ("name" ~ '[^[:space:]]'),
  CONSTRAINT "ck_blog_categories_slug" CHECK ("slug" COLLATE "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND "slug" COLLATE "C" !~ '[^a-z0-9-]')
);
CREATE UNIQUE INDEX "uq_blog_categories_slug" ON "blog_categories" ("slug");

CREATE TABLE "blog_category_translations" (
  "category_id" UUID NOT NULL,
  "locale" VARCHAR(2) NOT NULL,
  "name" VARCHAR(255) NOT NULL,
  "slug" VARCHAR(150) NOT NULL,
  "description" VARCHAR(500) NOT NULL DEFAULT '',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "blog_category_translations_pkey" PRIMARY KEY ("category_id", "locale"),
  CONSTRAINT "fk_blog_category_translations_owner" FOREIGN KEY ("category_id") REFERENCES "blog_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ck_blog_category_translations_locale" CHECK ("locale" = 'tr'),
  CONSTRAINT "ck_blog_category_translations_name" CHECK ("name" ~ '[^[:space:]]'),
  CONSTRAINT "ck_blog_category_translations_slug" CHECK ("slug" COLLATE "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND "slug" COLLATE "C" !~ '[^a-z0-9-]')
);
CREATE UNIQUE INDEX "uq_blog_category_translations_locale_slug" ON "blog_category_translations" ("locale", "slug");

CREATE TABLE "blog_post_categories" (
  "post_id" UUID NOT NULL,
  "category_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "blog_post_categories_pkey" PRIMARY KEY ("post_id", "category_id"),
  CONSTRAINT "fk_blog_post_categories_post" FOREIGN KEY ("post_id") REFERENCES "blog_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "fk_blog_post_categories_category" FOREIGN KEY ("category_id") REFERENCES "blog_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "idx_blog_post_categories_category_id_post_id" ON "blog_post_categories" ("category_id", "post_id");

CREATE TABLE "blog_tags" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "name" VARCHAR(255) NOT NULL,
  "slug" VARCHAR(150) NOT NULL,
  "description" VARCHAR(500) NOT NULL DEFAULT '',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "blog_tags_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_blog_tags_name" CHECK ("name" ~ '[^[:space:]]'),
  CONSTRAINT "ck_blog_tags_slug" CHECK ("slug" COLLATE "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND "slug" COLLATE "C" !~ '[^a-z0-9-]')
);
CREATE UNIQUE INDEX "uq_blog_tags_slug" ON "blog_tags" ("slug");

CREATE TABLE "blog_tag_translations" (
  "tag_id" UUID NOT NULL,
  "locale" VARCHAR(2) NOT NULL,
  "name" VARCHAR(255) NOT NULL,
  "slug" VARCHAR(150) NOT NULL,
  "description" VARCHAR(500) NOT NULL DEFAULT '',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "blog_tag_translations_pkey" PRIMARY KEY ("tag_id", "locale"),
  CONSTRAINT "fk_blog_tag_translations_owner" FOREIGN KEY ("tag_id") REFERENCES "blog_tags"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ck_blog_tag_translations_locale" CHECK ("locale" = 'tr'),
  CONSTRAINT "ck_blog_tag_translations_name" CHECK ("name" ~ '[^[:space:]]'),
  CONSTRAINT "ck_blog_tag_translations_slug" CHECK ("slug" COLLATE "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND "slug" COLLATE "C" !~ '[^a-z0-9-]')
);
CREATE UNIQUE INDEX "uq_blog_tag_translations_locale_slug" ON "blog_tag_translations" ("locale", "slug");

CREATE TABLE "blog_post_tags" (
  "post_id" UUID NOT NULL,
  "tag_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "blog_post_tags_pkey" PRIMARY KEY ("post_id", "tag_id"),
  CONSTRAINT "fk_blog_post_tags_post" FOREIGN KEY ("post_id") REFERENCES "blog_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "fk_blog_post_tags_tag" FOREIGN KEY ("tag_id") REFERENCES "blog_tags"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "idx_blog_post_tags_tag_id_post_id" ON "blog_post_tags" ("tag_id", "post_id");

COMMIT;
