BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE "services" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "title" VARCHAR(255) NOT NULL,
  "slug" VARCHAR(150) NOT NULL,
  "summary" VARCHAR(500) NOT NULL DEFAULT '',
  "body" TEXT NOT NULL DEFAULT '',
  "position" INTEGER NOT NULL DEFAULT 0,
  "is_visible" BOOLEAN NOT NULL DEFAULT false,
  "is_featured" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "services_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_services_title" CHECK ("title" ~ '[^[:space:]]'),
  CONSTRAINT "ck_services_slug" CHECK ("slug" COLLATE "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND "slug" COLLATE "C" !~ '[^a-z0-9-]'),
  CONSTRAINT "ck_services_body" CHECK (char_length("body") <= 100000),
  CONSTRAINT "ck_services_position" CHECK ("position" >= 0)
);
CREATE UNIQUE INDEX "uq_services_slug" ON "services" ("slug");
CREATE INDEX "idx_services_is_visible_position_id" ON "services" ("is_visible", "position", "id");
CREATE INDEX "idx_services_is_featured_position_id" ON "services" ("is_featured", "position", "id");

CREATE TABLE "service_translations" (
  "service_id" UUID NOT NULL,
  "locale" VARCHAR(2) NOT NULL,
  "title" VARCHAR(255) NOT NULL,
  "slug" VARCHAR(150) NOT NULL,
  "summary" VARCHAR(500) NOT NULL DEFAULT '',
  "body" TEXT NOT NULL DEFAULT '',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "service_translations_pkey" PRIMARY KEY ("service_id", "locale"),
  CONSTRAINT "ck_service_translations_locale" CHECK ("locale" = 'tr'),
  CONSTRAINT "fk_service_translations_owner" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ck_service_translations_title" CHECK ("title" ~ '[^[:space:]]'),
  CONSTRAINT "ck_service_translations_slug" CHECK ("slug" COLLATE "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND "slug" COLLATE "C" !~ '[^a-z0-9-]'),
  CONSTRAINT "ck_service_translations_body" CHECK (char_length("body") <= 100000)
);
CREATE UNIQUE INDEX "uq_service_translations_locale_slug" ON "service_translations" ("locale", "slug");

CREATE TABLE "clients" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "name" VARCHAR(255) NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "position" INTEGER NOT NULL DEFAULT 0,
  "is_visible" BOOLEAN NOT NULL DEFAULT false,
  "is_featured" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "clients_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_clients_name" CHECK ("name" ~ '[^[:space:]]'),
  CONSTRAINT "ck_clients_description" CHECK (char_length("description") <= 100000),
  CONSTRAINT "ck_clients_position" CHECK ("position" >= 0)
);
CREATE INDEX "idx_clients_is_visible_position_id" ON "clients" ("is_visible", "position", "id");
CREATE INDEX "idx_clients_is_featured_position_id" ON "clients" ("is_featured", "position", "id");

CREATE TABLE "client_translations" (
  "client_id" UUID NOT NULL,
  "locale" VARCHAR(2) NOT NULL,
  "name" VARCHAR(255) NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "client_translations_pkey" PRIMARY KEY ("client_id", "locale"),
  CONSTRAINT "ck_client_translations_locale" CHECK ("locale" = 'tr'),
  CONSTRAINT "fk_client_translations_owner" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ck_client_translations_name" CHECK ("name" ~ '[^[:space:]]'),
  CONSTRAINT "ck_client_translations_description" CHECK (char_length("description") <= 100000)
);


CREATE TABLE "projects" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "title" VARCHAR(255) NOT NULL,
  "slug" VARCHAR(150) NOT NULL,
  "summary" VARCHAR(500) NOT NULL DEFAULT '',
  "body" TEXT NOT NULL DEFAULT '',
  "client_id" UUID,
  "position" INTEGER NOT NULL DEFAULT 0,
  "is_visible" BOOLEAN NOT NULL DEFAULT false,
  "is_featured" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "projects_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_projects_title" CHECK ("title" ~ '[^[:space:]]'),
  CONSTRAINT "ck_projects_slug" CHECK ("slug" COLLATE "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND "slug" COLLATE "C" !~ '[^a-z0-9-]'),
  CONSTRAINT "ck_projects_body" CHECK (char_length("body") <= 100000),
  CONSTRAINT "fk_projects_client" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ck_projects_position" CHECK ("position" >= 0)
);
CREATE UNIQUE INDEX "uq_projects_slug" ON "projects" ("slug");
CREATE INDEX "idx_projects_client_id" ON "projects" ("client_id");
CREATE INDEX "idx_projects_is_visible_position_id" ON "projects" ("is_visible", "position", "id");
CREATE INDEX "idx_projects_is_featured_position_id" ON "projects" ("is_featured", "position", "id");

CREATE TABLE "project_translations" (
  "project_id" UUID NOT NULL,
  "locale" VARCHAR(2) NOT NULL,
  "title" VARCHAR(255) NOT NULL,
  "slug" VARCHAR(150) NOT NULL,
  "summary" VARCHAR(500) NOT NULL DEFAULT '',
  "body" TEXT NOT NULL DEFAULT '',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "project_translations_pkey" PRIMARY KEY ("project_id", "locale"),
  CONSTRAINT "ck_project_translations_locale" CHECK ("locale" = 'tr'),
  CONSTRAINT "fk_project_translations_owner" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ck_project_translations_title" CHECK ("title" ~ '[^[:space:]]'),
  CONSTRAINT "ck_project_translations_slug" CHECK ("slug" COLLATE "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND "slug" COLLATE "C" !~ '[^a-z0-9-]'),
  CONSTRAINT "ck_project_translations_body" CHECK (char_length("body") <= 100000)
);
CREATE UNIQUE INDEX "uq_project_translations_locale_slug" ON "project_translations" ("locale", "slug");

CREATE TABLE "case_studies" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "title" VARCHAR(255) NOT NULL,
  "slug" VARCHAR(150) NOT NULL,
  "problem" TEXT NOT NULL DEFAULT '',
  "solution" TEXT NOT NULL DEFAULT '',
  "outcome" TEXT NOT NULL DEFAULT '',
  "project_id" UUID NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  "is_visible" BOOLEAN NOT NULL DEFAULT false,
  "is_featured" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "case_studies_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_case_studies_title" CHECK ("title" ~ '[^[:space:]]'),
  CONSTRAINT "ck_case_studies_slug" CHECK ("slug" COLLATE "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND "slug" COLLATE "C" !~ '[^a-z0-9-]'),
  CONSTRAINT "ck_case_studies_problem" CHECK (char_length("problem") <= 100000),
  CONSTRAINT "ck_case_studies_solution" CHECK (char_length("solution") <= 100000),
  CONSTRAINT "ck_case_studies_outcome" CHECK (char_length("outcome") <= 100000),
  CONSTRAINT "fk_case_studies_project" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ck_case_studies_position" CHECK ("position" >= 0)
);
CREATE UNIQUE INDEX "uq_case_studies_slug" ON "case_studies" ("slug");
CREATE UNIQUE INDEX "uq_case_studies_project_id" ON "case_studies" ("project_id");
CREATE INDEX "idx_case_studies_is_visible_position_id" ON "case_studies" ("is_visible", "position", "id");
CREATE INDEX "idx_case_studies_is_featured_position_id" ON "case_studies" ("is_featured", "position", "id");

CREATE TABLE "case_study_translations" (
  "case_study_id" UUID NOT NULL,
  "locale" VARCHAR(2) NOT NULL,
  "title" VARCHAR(255) NOT NULL,
  "slug" VARCHAR(150) NOT NULL,
  "problem" TEXT NOT NULL DEFAULT '',
  "solution" TEXT NOT NULL DEFAULT '',
  "outcome" TEXT NOT NULL DEFAULT '',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "case_study_translations_pkey" PRIMARY KEY ("case_study_id", "locale"),
  CONSTRAINT "ck_case_study_translations_locale" CHECK ("locale" = 'tr'),
  CONSTRAINT "fk_case_study_translations_owner" FOREIGN KEY ("case_study_id") REFERENCES "case_studies"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ck_case_study_translations_title" CHECK ("title" ~ '[^[:space:]]'),
  CONSTRAINT "ck_case_study_translations_slug" CHECK ("slug" COLLATE "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND "slug" COLLATE "C" !~ '[^a-z0-9-]'),
  CONSTRAINT "ck_case_study_translations_problem" CHECK (char_length("problem") <= 100000),
  CONSTRAINT "ck_case_study_translations_solution" CHECK (char_length("solution") <= 100000),
  CONSTRAINT "ck_case_study_translations_outcome" CHECK (char_length("outcome") <= 100000)
);
CREATE UNIQUE INDEX "uq_case_study_translations_locale_slug" ON "case_study_translations" ("locale", "slug");

CREATE TABLE "team_members" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "name" VARCHAR(255) NOT NULL,
  "role" VARCHAR(255) NOT NULL,
  "bio" TEXT NOT NULL DEFAULT '',
  "position" INTEGER NOT NULL DEFAULT 0,
  "is_visible" BOOLEAN NOT NULL DEFAULT false,
  "is_featured" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "team_members_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_team_members_name" CHECK ("name" ~ '[^[:space:]]'),
  CONSTRAINT "ck_team_members_role" CHECK ("role" ~ '[^[:space:]]'),
  CONSTRAINT "ck_team_members_bio" CHECK (char_length("bio") <= 100000),
  CONSTRAINT "ck_team_members_position" CHECK ("position" >= 0)
);
CREATE INDEX "idx_team_members_is_visible_position_id" ON "team_members" ("is_visible", "position", "id");
CREATE INDEX "idx_team_members_is_featured_position_id" ON "team_members" ("is_featured", "position", "id");

CREATE TABLE "team_member_translations" (
  "team_member_id" UUID NOT NULL,
  "locale" VARCHAR(2) NOT NULL,
  "role" VARCHAR(255) NOT NULL,
  "bio" TEXT NOT NULL DEFAULT '',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "team_member_translations_pkey" PRIMARY KEY ("team_member_id", "locale"),
  CONSTRAINT "ck_team_member_translations_locale" CHECK ("locale" = 'tr'),
  CONSTRAINT "fk_team_member_translations_owner" FOREIGN KEY ("team_member_id") REFERENCES "team_members"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ck_team_member_translations_role" CHECK ("role" ~ '[^[:space:]]'),
  CONSTRAINT "ck_team_member_translations_bio" CHECK (char_length("bio") <= 100000)
);


CREATE TABLE "faqs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "question" VARCHAR(255) NOT NULL,
  "answer" TEXT NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  "is_visible" BOOLEAN NOT NULL DEFAULT false,
  "is_featured" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "faqs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_faqs_question" CHECK ("question" ~ '[^[:space:]]'),
  CONSTRAINT "ck_faqs_answer" CHECK (char_length("answer") <= 100000 AND "answer" ~ '[^[:space:]]'),
  CONSTRAINT "ck_faqs_position" CHECK ("position" >= 0)
);
CREATE INDEX "idx_faqs_is_visible_position_id" ON "faqs" ("is_visible", "position", "id");
CREATE INDEX "idx_faqs_is_featured_position_id" ON "faqs" ("is_featured", "position", "id");

CREATE TABLE "faq_translations" (
  "faq_id" UUID NOT NULL,
  "locale" VARCHAR(2) NOT NULL,
  "question" VARCHAR(255) NOT NULL,
  "answer" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "faq_translations_pkey" PRIMARY KEY ("faq_id", "locale"),
  CONSTRAINT "ck_faq_translations_locale" CHECK ("locale" = 'tr'),
  CONSTRAINT "fk_faq_translations_owner" FOREIGN KEY ("faq_id") REFERENCES "faqs"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ck_faq_translations_question" CHECK ("question" ~ '[^[:space:]]'),
  CONSTRAINT "ck_faq_translations_answer" CHECK (char_length("answer") <= 100000 AND "answer" ~ '[^[:space:]]')
);


CREATE TABLE "testimonials" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "author_name" VARCHAR(255) NOT NULL,
  "quote" TEXT NOT NULL,
  "author_role" VARCHAR(500) NOT NULL DEFAULT '',
  "client_id" UUID,
  "position" INTEGER NOT NULL DEFAULT 0,
  "is_visible" BOOLEAN NOT NULL DEFAULT false,
  "is_featured" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "testimonials_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_testimonials_author_name" CHECK ("author_name" ~ '[^[:space:]]'),
  CONSTRAINT "ck_testimonials_quote" CHECK (char_length("quote") <= 100000 AND "quote" ~ '[^[:space:]]'),
  CONSTRAINT "fk_testimonials_client" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ck_testimonials_position" CHECK ("position" >= 0)
);
CREATE INDEX "idx_testimonials_client_id" ON "testimonials" ("client_id");
CREATE INDEX "idx_testimonials_is_visible_position_id" ON "testimonials" ("is_visible", "position", "id");
CREATE INDEX "idx_testimonials_is_featured_position_id" ON "testimonials" ("is_featured", "position", "id");

CREATE TABLE "testimonial_translations" (
  "testimonial_id" UUID NOT NULL,
  "locale" VARCHAR(2) NOT NULL,
  "quote" TEXT NOT NULL,
  "author_role" VARCHAR(500) NOT NULL DEFAULT '',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "testimonial_translations_pkey" PRIMARY KEY ("testimonial_id", "locale"),
  CONSTRAINT "ck_testimonial_translations_locale" CHECK ("locale" = 'tr'),
  CONSTRAINT "fk_testimonial_translations_owner" FOREIGN KEY ("testimonial_id") REFERENCES "testimonials"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ck_testimonial_translations_quote" CHECK (char_length("quote") <= 100000 AND "quote" ~ '[^[:space:]]')
);


COMMIT;
