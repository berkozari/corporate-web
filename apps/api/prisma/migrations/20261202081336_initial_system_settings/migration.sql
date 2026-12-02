-- CreateEnum
CREATE TYPE "setting_group" AS ENUM ('GENERAL', 'SEO', 'CONTACT', 'SYSTEM');

-- CreateTable
CREATE TABLE "system_settings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "key" VARCHAR(150) NOT NULL,
    "value" JSONB NOT NULL,
    "group" "setting_group" NOT NULL DEFAULT 'GENERAL',
    "description" VARCHAR(500),
    "is_public" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "system_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_system_settings_key" ON "system_settings"("key");

-- CreateIndex
CREATE INDEX "idx_system_settings_group" ON "system_settings"("group");
