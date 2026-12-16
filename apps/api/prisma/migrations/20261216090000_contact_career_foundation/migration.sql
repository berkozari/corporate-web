BEGIN;

SET LOCAL lock_timeout = '10s';

CREATE TYPE "contact_submission_status" AS ENUM ('NEW', 'IN_PROGRESS', 'RESOLVED', 'SPAM', 'ARCHIVED');

CREATE TYPE "job_opening_status" AS ENUM ('DRAFT', 'PUBLISHED', 'CLOSED', 'ARCHIVED');

CREATE TYPE "job_employment_type" AS ENUM ('FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP', 'TEMPORARY');

CREATE TYPE "job_workplace_type" AS ENUM ('ON_SITE', 'HYBRID', 'REMOTE');

CREATE TYPE "job_application_status" AS ENUM ('NEW', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'HIRED', 'REJECTED', 'WITHDRAWN');

CREATE TYPE "job_application_document_status" AS ENUM ('QUARANTINED', 'CLEAN', 'REJECTED');

CREATE TABLE "contact_submissions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "full_name" VARCHAR(120) NOT NULL,
  "email" VARCHAR(254) NOT NULL,
  "phone" VARCHAR(32),
  "locale" VARCHAR(2) NOT NULL,
  "privacy_notice_version" VARCHAR(64) NOT NULL,
  "privacy_acknowledged_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "subject" VARCHAR(200) NOT NULL,
  "message" VARCHAR(5000) NOT NULL,
  "status" "contact_submission_status" NOT NULL DEFAULT 'NEW',
  "version" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "contact_submissions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_contact_submissions_full_name_nonblank" CHECK ("full_name" ~ '[^[:space:]]'),
  CONSTRAINT "ck_contact_submissions_email_nonblank" CHECK ("email" ~ '[^[:space:]]'),
  CONSTRAINT "ck_contact_submissions_privacy_notice_version_nonblank" CHECK ("privacy_notice_version" ~ '[^[:space:]]'),
  CONSTRAINT "ck_contact_submissions_locale" CHECK ("locale" IN ('en', 'tr')),
  CONSTRAINT "ck_contact_submissions_subject_nonblank" CHECK ("subject" ~ '[^[:space:]]'),
  CONSTRAINT "ck_contact_submissions_message_nonblank" CHECK ("message" ~ '[^[:space:]]'),
  CONSTRAINT "ck_contact_submissions_version" CHECK ("version" >= 0)
);

CREATE INDEX "idx_contact_submissions_status_created_id" ON "contact_submissions" ("status", "created_at", "id");

CREATE INDEX "idx_contact_submissions_created_id" ON "contact_submissions" ("created_at", "id");

CREATE TABLE "contact_submission_notes" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "submission_id" UUID NOT NULL,
  "author_id" UUID,
  "body" VARCHAR(2000) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "contact_submission_notes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_contact_submission_notes_body_nonblank" CHECK ("body" ~ '[^[:space:]]'),
  CONSTRAINT "fk_contact_submission_notes_submission" FOREIGN KEY ("submission_id") REFERENCES "contact_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "fk_contact_submission_notes_author" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "idx_contact_submission_notes_owner_created_id" ON "contact_submission_notes" ("submission_id", "created_at", "id");

CREATE INDEX "idx_contact_submission_notes_author_id" ON "contact_submission_notes" ("author_id");

CREATE TABLE "contact_submission_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "submission_id" UUID NOT NULL,
  "actor_id" UUID,
  "from_status" "contact_submission_status" NOT NULL,
  "to_status" "contact_submission_status" NOT NULL,
  "version" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "contact_submission_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_contact_submission_events_transition" CHECK ("from_status" <> "to_status" AND "version" > 0),
  CONSTRAINT "fk_contact_submission_events_submission" FOREIGN KEY ("submission_id") REFERENCES "contact_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "fk_contact_submission_events_actor" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "uq_contact_submission_events_owner_version" ON "contact_submission_events" ("submission_id", "version");

CREATE INDEX "idx_contact_submission_events_actor_id" ON "contact_submission_events" ("actor_id");

CREATE TABLE "job_openings" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "title" VARCHAR(255) NOT NULL,
  "slug" VARCHAR(150) NOT NULL,
  "department" VARCHAR(120) NOT NULL,
  "location" VARCHAR(160) NOT NULL,
  "summary" VARCHAR(500) NOT NULL DEFAULT '',
  "description" VARCHAR(20000) NOT NULL DEFAULT '',
  "employment_type" "job_employment_type" NOT NULL,
  "workplace_type" "job_workplace_type" NOT NULL,
  "application_deadline" TIMESTAMPTZ(3),
  "published_at" TIMESTAMPTZ(3),
  "status" "job_opening_status" NOT NULL DEFAULT 'DRAFT',
  "version" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "job_openings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_job_openings_title_nonblank" CHECK ("title" ~ '[^[:space:]]'),
  CONSTRAINT "ck_job_openings_department_nonblank" CHECK ("department" ~ '[^[:space:]]'),
  CONSTRAINT "ck_job_openings_location_nonblank" CHECK ("location" ~ '[^[:space:]]'),
  CONSTRAINT "ck_job_openings_slug" CHECK ("slug" COLLATE "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND "slug" COLLATE "C" !~ '[^a-z0-9-]' ),
  CONSTRAINT "ck_job_openings_version" CHECK ("version" >= 0),
  CONSTRAINT "ck_job_openings_published" CHECK (("status" = 'PUBLISHED') = ("published_at" IS NOT NULL))
);

CREATE UNIQUE INDEX "uq_job_openings_slug" ON "job_openings" ("slug");

CREATE INDEX "idx_job_openings_status_published_id" ON "job_openings" ("status", "published_at", "id");

CREATE INDEX "idx_job_openings_status_deadline" ON "job_openings" ("status", "application_deadline");

CREATE TABLE "job_opening_translations" (
  "job_id" UUID NOT NULL,
  "locale" VARCHAR(2) NOT NULL,
  "title" VARCHAR(255) NOT NULL,
  "slug" VARCHAR(150) NOT NULL,
  "department" VARCHAR(120) NOT NULL,
  "location" VARCHAR(160) NOT NULL,
  "summary" VARCHAR(500) NOT NULL DEFAULT '',
  "description" VARCHAR(20000) NOT NULL DEFAULT '',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "job_opening_translations_pkey" PRIMARY KEY ("job_id", "locale"),
  CONSTRAINT "ck_job_opening_translations_title_nonblank" CHECK ("title" ~ '[^[:space:]]'),
  CONSTRAINT "ck_job_opening_translations_department_nonblank" CHECK ("department" ~ '[^[:space:]]'),
  CONSTRAINT "ck_job_opening_translations_location_nonblank" CHECK ("location" ~ '[^[:space:]]'),
  CONSTRAINT "ck_job_opening_translations_slug" CHECK ("slug" COLLATE "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND "slug" COLLATE "C" !~ '[^a-z0-9-]' ),
  CONSTRAINT "ck_job_opening_translations_locale" CHECK ("locale" = 'tr'),
  CONSTRAINT "fk_job_opening_translations_job" FOREIGN KEY ("job_id") REFERENCES "job_openings"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "uq_job_opening_translations_locale_slug" ON "job_opening_translations" ("locale", "slug");

CREATE TABLE "job_applications" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "job_id" UUID NOT NULL,
  "full_name" VARCHAR(120) NOT NULL,
  "email" VARCHAR(254) NOT NULL,
  "phone" VARCHAR(32),
  "locale" VARCHAR(2) NOT NULL,
  "privacy_notice_version" VARCHAR(64) NOT NULL,
  "privacy_acknowledged_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "cover_letter" VARCHAR(5000) NOT NULL DEFAULT '',
  "status" "job_application_status" NOT NULL DEFAULT 'NEW',
  "version" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "job_applications_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_job_applications_full_name_nonblank" CHECK ("full_name" ~ '[^[:space:]]'),
  CONSTRAINT "ck_job_applications_email_nonblank" CHECK ("email" ~ '[^[:space:]]'),
  CONSTRAINT "ck_job_applications_privacy_notice_version_nonblank" CHECK ("privacy_notice_version" ~ '[^[:space:]]'),
  CONSTRAINT "ck_job_applications_locale" CHECK ("locale" IN ('en', 'tr')),
  CONSTRAINT "ck_job_applications_version" CHECK ("version" >= 0),
  CONSTRAINT "fk_job_applications_job" FOREIGN KEY ("job_id") REFERENCES "job_openings"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "idx_job_applications_status_created_id" ON "job_applications" ("status", "created_at", "id");

CREATE INDEX "idx_job_applications_created_id" ON "job_applications" ("created_at", "id");

CREATE INDEX "idx_job_applications_job_status_created_id" ON "job_applications" ("job_id", "status", "created_at", "id");

CREATE TABLE "job_application_documents" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "application_id" UUID NOT NULL,
  "storage_key" VARCHAR(160) NOT NULL,
  "mime_type" VARCHAR(127) NOT NULL DEFAULT 'application/pdf',
  "size_bytes" INTEGER NOT NULL,
  "checksum_sha256" VARCHAR(64) NOT NULL,
  "status" "job_application_document_status" NOT NULL DEFAULT 'QUARANTINED',
  "scanned_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "job_application_documents_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fk_job_application_documents_application" FOREIGN KEY ("application_id") REFERENCES "job_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ck_job_application_documents_storage_key" CHECK ("storage_key" = 'career/cv/' || "id"::text || '.pdf'),
  CONSTRAINT "ck_job_application_documents_mime" CHECK ("mime_type" = 'application/pdf'),
  CONSTRAINT "ck_job_application_documents_size" CHECK ("size_bytes" BETWEEN 1 AND 5242880),
  CONSTRAINT "ck_job_application_documents_sha256" CHECK ("checksum_sha256" COLLATE "C" ~ '^[a-f0-9]{64}$' AND length("checksum_sha256") = 64),
  CONSTRAINT "ck_job_application_documents_scan" CHECK (("status" = 'QUARANTINED') = ("scanned_at" IS NULL))
);

CREATE UNIQUE INDEX "uq_job_application_documents_application_id" ON "job_application_documents" ("application_id");

CREATE UNIQUE INDEX "uq_job_application_documents_storage_key" ON "job_application_documents" ("storage_key");

CREATE INDEX "idx_job_application_documents_status_created_id" ON "job_application_documents" ("status", "created_at", "id");

CREATE TABLE "job_application_notes" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "application_id" UUID NOT NULL,
  "author_id" UUID,
  "body" VARCHAR(2000) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "job_application_notes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_job_application_notes_body_nonblank" CHECK ("body" ~ '[^[:space:]]'),
  CONSTRAINT "fk_job_application_notes_application" FOREIGN KEY ("application_id") REFERENCES "job_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "fk_job_application_notes_author" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "idx_job_application_notes_owner_created_id" ON "job_application_notes" ("application_id", "created_at", "id");

CREATE INDEX "idx_job_application_notes_author_id" ON "job_application_notes" ("author_id");

CREATE TABLE "job_application_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "application_id" UUID NOT NULL,
  "actor_id" UUID,
  "from_status" "job_application_status" NOT NULL,
  "to_status" "job_application_status" NOT NULL,
  "version" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "job_application_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_job_application_events_transition" CHECK ("from_status" <> "to_status" AND "version" > 0),
  CONSTRAINT "fk_job_application_events_application" FOREIGN KEY ("application_id") REFERENCES "job_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "fk_job_application_events_actor" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "uq_job_application_events_owner_version" ON "job_application_events" ("application_id", "version");

CREATE INDEX "idx_job_application_events_actor_id" ON "job_application_events" ("actor_id");

COMMIT;
