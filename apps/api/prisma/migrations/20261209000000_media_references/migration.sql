CREATE TABLE "media_references" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "media_asset_id" UUID NOT NULL,
  "owner_key" VARCHAR(255) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "media_references_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fk_media_references_asset" FOREIGN KEY ("media_asset_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "uq_media_references_asset_owner" ON "media_references"("media_asset_id", "owner_key");
