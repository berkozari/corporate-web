BEGIN;

CREATE TYPE "media_kind" AS ENUM ('IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT');
CREATE TYPE "media_status" AS ENUM ('PENDING_UPLOAD', 'UPLOADED', 'PROCESSING', 'READY', 'FAILED', 'DELETING', 'DELETED');

CREATE TABLE "media_assets" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "uploaded_by_id" UUID,
  "original_filename" VARCHAR(255) NOT NULL,
  "upload_key" VARCHAR(512) NOT NULL,
  "storage_key" VARCHAR(512) NOT NULL,
  "kind" "media_kind" NOT NULL,
  "status" "media_status" NOT NULL DEFAULT 'PENDING_UPLOAD',
  "expected_mime_type" VARCHAR(127) NOT NULL,
  "expected_size_bytes" BIGINT NOT NULL,
  "mime_type" VARCHAR(127),
  "size_bytes" BIGINT,
  "checksum_sha256" VARCHAR(64),
  "width" INTEGER,
  "height" INTEGER,
  "alt_text" VARCHAR(500),
  "title" VARCHAR(255),
  "upload_expires_at" TIMESTAMPTZ(3) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  "deleted_at" TIMESTAMPTZ(3),
  CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fk_media_assets_uploaded_by" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "ck_media_assets_sizes" CHECK ("expected_size_bytes" > 0 AND ("size_bytes" IS NULL OR "size_bytes" > 0)),
  CONSTRAINT "ck_media_assets_dimensions" CHECK (("width" IS NULL AND "height" IS NULL) OR ("width" IS NOT NULL AND "height" IS NOT NULL AND "width" > 0 AND "height" > 0)),
  CONSTRAINT "ck_media_assets_checksum" CHECK ("checksum_sha256" IS NULL OR "checksum_sha256" ~ '^[a-f0-9]{64}$'),
  CONSTRAINT "ck_media_assets_keys" CHECK ("upload_key" = 'media/staging/' || "id"::text AND "storage_key" = 'media/originals/' || "id"::text),
  CONSTRAINT "ck_media_assets_deleted" CHECK (("status" = 'DELETED') = ("deleted_at" IS NOT NULL)),
  CONSTRAINT "ck_media_assets_ready" CHECK ("status" <> 'READY' OR ("mime_type" IS NOT NULL AND "size_bytes" IS NOT NULL AND "checksum_sha256" IS NOT NULL))
);

CREATE UNIQUE INDEX "uq_media_assets_upload_key" ON "media_assets"("upload_key");
CREATE UNIQUE INDEX "uq_media_assets_storage_key" ON "media_assets"("storage_key");
CREATE INDEX "idx_media_assets_status_created" ON "media_assets"("status", "created_at", "id");
CREATE INDEX "idx_media_assets_kind_created" ON "media_assets"("kind", "created_at", "id");
CREATE INDEX "idx_media_assets_uploaded_by" ON "media_assets"("uploaded_by_id");
CREATE INDEX "idx_media_assets_upload_expiry" ON "media_assets"("status", "upload_expires_at");

COMMIT;
