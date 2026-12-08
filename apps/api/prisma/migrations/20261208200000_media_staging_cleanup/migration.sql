BEGIN;

ALTER TABLE "media_assets" ADD COLUMN "staging_cleaned_at" TIMESTAMPTZ(3);
CREATE INDEX "idx_media_assets_staging_cleanup" ON "media_assets"("staging_cleaned_at", "upload_expires_at");

COMMIT;
