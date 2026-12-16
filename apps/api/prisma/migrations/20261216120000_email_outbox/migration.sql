CREATE TYPE "email_outbox_kind" AS ENUM ('CONTACT_ACKNOWLEDGMENT', 'CONTACT_ADMIN_NOTIFICATION', 'APPLICATION_ACKNOWLEDGMENT', 'APPLICATION_ADMIN_NOTIFICATION');
CREATE TYPE "email_outbox_status" AS ENUM ('PENDING', 'PROCESSING', 'SENT', 'FAILED', 'UNCERTAIN', 'CANCELLED');

CREATE TABLE "email_outbox" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "contact_id" UUID,
  "application_id" UUID,
  "kind" "email_outbox_kind" NOT NULL,
  "locale" VARCHAR(2) NOT NULL,
  "status" "email_outbox_status" NOT NULL DEFAULT 'PENDING',
  "attempt_count" INTEGER NOT NULL DEFAULT 0,
  "generation" INTEGER NOT NULL DEFAULT 0,
  "next_attempt_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lease_until" TIMESTAMPTZ(3),
  "last_error_code" VARCHAR(64),
  "sent_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "email_outbox_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fk_email_outbox_contact" FOREIGN KEY ("contact_id") REFERENCES "contact_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "fk_email_outbox_application" FOREIGN KEY ("application_id") REFERENCES "job_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ck_email_outbox_owner" CHECK (("contact_id" IS NOT NULL AND "application_id" IS NULL AND "kind" IN ('CONTACT_ACKNOWLEDGMENT','CONTACT_ADMIN_NOTIFICATION')) OR ("application_id" IS NOT NULL AND "contact_id" IS NULL AND "kind" IN ('APPLICATION_ACKNOWLEDGMENT','APPLICATION_ADMIN_NOTIFICATION'))),
  CONSTRAINT "ck_email_outbox_locale" CHECK ("locale" IN ('en','tr')),
  CONSTRAINT "ck_email_outbox_attempts" CHECK ("attempt_count" BETWEEN 0 AND 5 AND "generation" >= "attempt_count" AND ("status" <> 'PENDING' OR "attempt_count" < 5)),
  CONSTRAINT "ck_email_outbox_lease" CHECK (("status" = 'PROCESSING') = ("lease_until" IS NOT NULL)),
  CONSTRAINT "ck_email_outbox_sent" CHECK (("status" = 'SENT') = ("sent_at" IS NOT NULL)),
  CONSTRAINT "ck_email_outbox_error" CHECK ("last_error_code" IS NULL OR "last_error_code" IN ('EMAIL_SMTP_RETRYABLE','EMAIL_SMTP_REJECTED','EMAIL_SMTP_UNCONFIRMED','EMAIL_INVALID_NOTIFICATION','EMAIL_LEASE_EXPIRED','EMAIL_ACK_DISABLED'))
);
CREATE UNIQUE INDEX "uq_email_outbox_contact_kind" ON "email_outbox"("contact_id", "kind");
CREATE UNIQUE INDEX "uq_email_outbox_application_kind" ON "email_outbox"("application_id", "kind");
CREATE INDEX "idx_email_outbox_due" ON "email_outbox"("status", "next_attempt_at", "id");
CREATE INDEX "idx_email_outbox_lease" ON "email_outbox"("status", "lease_until");
