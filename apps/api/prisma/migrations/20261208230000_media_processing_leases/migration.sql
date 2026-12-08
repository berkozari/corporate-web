ALTER TABLE "media_assets"
  ADD COLUMN "processing_attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "processing_token" UUID,
  ADD COLUMN "processing_lease_until" TIMESTAMPTZ(3),
  ADD COLUMN "processing_available_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "media_assets"
  ADD CONSTRAINT "ck_media_processing_attempts" CHECK ("processing_attempts" BETWEEN 0 AND 3),
  ADD CONSTRAINT "ck_media_processing_lease" CHECK (("processing_token" IS NULL AND "processing_lease_until" IS NULL) OR ("processing_token" IS NOT NULL AND "processing_lease_until" IS NOT NULL AND "status" = 'PROCESSING'));
CREATE INDEX "idx_media_processing_available" ON "media_assets" ("status", "processing_available_at", "id");
CREATE INDEX "idx_media_processing_lease" ON "media_assets" ("status", "processing_lease_until", "id");
