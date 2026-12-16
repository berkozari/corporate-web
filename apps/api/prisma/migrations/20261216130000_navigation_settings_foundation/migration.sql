BEGIN;

CREATE TYPE "menu_location" AS ENUM ('HEADER', 'FOOTER', 'UTILITY');
CREATE TYPE "menu_target_type" AS ENUM ('PAGE', 'ROUTE', 'EXTERNAL', 'GROUP');

CREATE TABLE "menus" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "location" "menu_location" NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "is_enabled" BOOLEAN NOT NULL DEFAULT false,
  "version" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "menus_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_menus_name" CHECK (btrim("name") <> ''),
  CONSTRAINT "ck_menus_version" CHECK ("version" >= 0)
);

CREATE UNIQUE INDEX "uq_menus_location" ON "menus" ("location");

CREATE TABLE "menu_items" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "menu_id" UUID NOT NULL,
  "parent_id" UUID,
  "page_id" UUID,
  "target_type" "menu_target_type" NOT NULL,
  "label" VARCHAR(160) NOT NULL,
  "route_key" VARCHAR(100),
  "external_url" VARCHAR(2048),
  "position" INTEGER NOT NULL DEFAULT 0,
  "is_enabled" BOOLEAN NOT NULL DEFAULT true,
  "open_in_new_tab" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "menu_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_menu_items_position" CHECK ("position" >= 0),
  CONSTRAINT "ck_menu_items_label" CHECK (btrim("label") <> ''),
  CONSTRAINT "ck_menu_items_no_self_parent" CHECK ("parent_id" IS NULL OR "parent_id" <> "id"),
  CONSTRAINT "ck_menu_items_target" CHECK (
    ("target_type" = 'PAGE' AND "page_id" IS NOT NULL AND "route_key" IS NULL AND "external_url" IS NULL)
    OR ("target_type" = 'ROUTE' AND "page_id" IS NULL AND "route_key" IS NOT NULL AND "route_key" ~ '^[a-z][a-z0-9-]*$' AND "external_url" IS NULL)
    OR ("target_type" = 'EXTERNAL' AND "page_id" IS NULL AND "route_key" IS NULL AND "external_url" IS NOT NULL AND "external_url" ~ '^https?://[^[:space:]]+$')
    OR ("target_type" = 'GROUP' AND "page_id" IS NULL AND "route_key" IS NULL AND "external_url" IS NULL)
  ),
  CONSTRAINT "ck_menu_items_new_tab" CHECK (NOT "open_in_new_tab" OR "target_type" = 'EXTERNAL')
);

CREATE UNIQUE INDEX "uq_menu_items_menu_id" ON "menu_items" ("menu_id", "id");
CREATE INDEX "idx_menu_items_sibling_order" ON "menu_items" ("menu_id", "parent_id", "position", "id");
CREATE INDEX "idx_menu_items_page" ON "menu_items" ("page_id");

ALTER TABLE "menu_items" ADD CONSTRAINT "fk_menu_items_menu" FOREIGN KEY ("menu_id") REFERENCES "menus" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "menu_items" ADD CONSTRAINT "fk_menu_items_parent" FOREIGN KEY ("menu_id", "parent_id") REFERENCES "menu_items" ("menu_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "menu_items" ADD CONSTRAINT "fk_menu_items_page" FOREIGN KEY ("page_id") REFERENCES "pages" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE TABLE "menu_item_translations" (
  "menu_item_id" UUID NOT NULL,
  "locale" VARCHAR(2) NOT NULL,
  "label" VARCHAR(160) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "menu_item_translations_pkey" PRIMARY KEY ("menu_item_id", "locale"),
  CONSTRAINT "ck_menu_item_translations_locale" CHECK ("locale" = 'tr'),
  CONSTRAINT "ck_menu_item_translations_label" CHECK (btrim("label") <> '')
);

ALTER TABLE "menu_item_translations" ADD CONSTRAINT "fk_menu_item_translations_item" FOREIGN KEY ("menu_item_id") REFERENCES "menu_items" ("id") ON DELETE CASCADE ON UPDATE RESTRICT;

COMMIT;
