BEGIN;

CREATE TYPE "media_variant_kind" AS ENUM ('THUMBNAIL', 'MEDIUM', 'LARGE');
CREATE TABLE "media_variants" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "media_asset_id" UUID NOT NULL,
  "kind" "media_variant_kind" NOT NULL,
  "storage_key" VARCHAR(512) NOT NULL,
  "mime_type" VARCHAR(127) NOT NULL,
  "size_bytes" BIGINT NOT NULL,
  "width" INTEGER NOT NULL,
  "height" INTEGER NOT NULL,
  "checksum_sha256" VARCHAR(64) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "media_variants_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fk_media_variants_asset" FOREIGN KEY ("media_asset_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ck_media_variants_key" CHECK ("storage_key" = 'media/variants/' || "media_asset_id"::text || '/' || "id"::text || '.webp'),
  CONSTRAINT "ck_media_variants_size" CHECK ("size_bytes" BETWEEN 1 AND 8388608),
  CONSTRAINT "ck_media_variants_mime" CHECK ("mime_type" = 'image/webp'),
  CONSTRAINT "ck_media_variants_checksum" CHECK ("checksum_sha256" ~ '^[a-f0-9]{64}$'),
  CONSTRAINT "ck_media_variants_dimensions" CHECK ("width" > 0 AND "height" > 0 AND greatest("width", "height") <= CASE "kind" WHEN 'THUMBNAIL' THEN 320 WHEN 'MEDIUM' THEN 960 WHEN 'LARGE' THEN 1920 END)
);
CREATE UNIQUE INDEX "uq_media_variants_asset_kind" ON "media_variants"("media_asset_id", "kind");
CREATE UNIQUE INDEX "uq_media_variants_storage_key" ON "media_variants"("storage_key");

COMMIT;
