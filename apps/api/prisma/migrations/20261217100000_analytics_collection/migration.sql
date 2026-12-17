BEGIN;
ALTER TABLE "analytics_events" ADD COLUMN "page_category" VARCHAR(20), ADD COLUMN "referrer" VARCHAR(8);
-- Nullable for Paket A fixtures/legacy rows. New collection always supplies a category.
ALTER TABLE "analytics_events" ADD CONSTRAINT "ck_analytics_events_category" CHECK (
  (page_category IS NULL AND referrer IS NULL) OR
  (page_category IS NOT NULL AND page_category IN ('HOME','CMS_PAGE','BLOG_LIST','BLOG_DETAIL','CAREER_LIST','CAREER_DETAIL','CONTACT')
    AND ((page_category IN ('CMS_PAGE','BLOG_DETAIL','CAREER_DETAIL') AND content_id IS NOT NULL)
      OR (page_category NOT IN ('CMS_PAGE','BLOG_DETAIL','CAREER_DETAIL') AND content_id IS NULL))
    AND ((kind = 'PAGE_VIEW' AND referrer IS NOT NULL AND referrer IN ('DIRECT','INTERNAL','EXTERNAL'))
      OR (kind = 'CONTACT_SUBMITTED' AND page_category = 'CONTACT' AND referrer IS NULL)
      OR (kind = 'JOB_APPLICATION_SUBMITTED' AND page_category = 'CAREER_DETAIL' AND referrer IS NULL)))
);
CREATE INDEX "idx_analytics_events_content_time" ON "analytics_events" ("page_category", "content_id", "occurred_at");
COMMIT;
