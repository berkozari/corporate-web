BEGIN;

CREATE TYPE "analytics_event_kind" AS ENUM ('PAGE_VIEW', 'CONTACT_SUBMITTED', 'JOB_APPLICATION_SUBMITTED');

CREATE TABLE "audit_logs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "request_id" UUID NOT NULL,
  "actor_id" UUID NOT NULL,
  "actor_role" "user_role" NOT NULL,
  "permissions" TEXT[],
  "method" VARCHAR(6) NOT NULL,
  "route_pattern" VARCHAR(200),
  "resource_id" UUID,
  "status_code" INTEGER NOT NULL,
  "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_audit_logs_method" CHECK ("method" IN ('POST', 'PUT', 'PATCH', 'DELETE')),
  CONSTRAINT "ck_audit_logs_status" CHECK ("status_code" BETWEEN 200 AND 299),
  CONSTRAINT "ck_audit_logs_permissions" CHECK ("permissions" IS NOT NULL AND cardinality("permissions") BETWEEN 1 AND 10 AND array_position("permissions", NULL) IS NULL)
);
CREATE UNIQUE INDEX "uq_audit_logs_request_id" ON "audit_logs" ("request_id");
CREATE INDEX "idx_audit_logs_time_id" ON "audit_logs" ("occurred_at", "id");
CREATE INDEX "idx_audit_logs_actor_time_id" ON "audit_logs" ("actor_id", "occurred_at", "id");
CREATE INDEX "idx_audit_logs_permissions" ON "audit_logs" USING GIN ("permissions");

CREATE TABLE "analytics_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "kind" "analytics_event_kind" NOT NULL,
  "locale" VARCHAR(2) NOT NULL,
  "content_id" UUID,
  "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "analytics_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ck_analytics_events_locale" CHECK ("locale" IN ('en', 'tr'))
);
CREATE INDEX "idx_analytics_events_time" ON "analytics_events" ("occurred_at");
CREATE INDEX "idx_analytics_events_kind_time" ON "analytics_events" ("kind", "occurred_at");

COMMIT;
