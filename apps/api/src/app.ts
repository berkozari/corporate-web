import { createPublicAnalyticsRouter } from "./routes/public-analytics.routes.js";
import { auditCapture } from "./modules/audit/audit.module.js";
import { createMonitoringRouter } from "./routes/monitoring.routes.js";
import { processMetrics } from "./modules/monitoring/process-metrics.js";
import { createAnalyticsReportRouter } from "./routes/analytics-report.routes.js";
import { createAuditLogRouter } from "./routes/audit-log.routes.js";
import { createPublicSiteRouter } from "./routes/public-site.routes.js";
import { createSiteLegalConsentRouter } from "./routes/site-legal-consent.routes.js";
import { createSiteConfigurationRouter } from "./routes/site-configuration.routes.js";
import { createNavigationRouter } from "./routes/navigation.routes.js";
import {
  createPublicJobApplicationRouter,
  createJobApplicationManagementRouter,
} from "./routes/job-application.routes.js";
import { createBlogPostRouter } from "./routes/blog-post.routes.js";
import { createBlogAuthorRouter } from "./routes/blog-author.routes.js";
import { createBlogCategoryRouter } from "./routes/blog-category.routes.js";
import { createBlogTagRouter } from "./routes/blog-tag.routes.js";
import { createBlogPublicationRouter } from "./routes/blog-publication.routes.js";
import { createBlogRelationshipsRouter } from "./routes/blog-relationships.routes.js";
import { createServiceRouter } from "./routes/service.routes.js";
import { createProjectRouter } from "./routes/project.routes.js";
import { createCaseStudyRouter } from "./routes/case-study.routes.js";
import { createTeamMemberRouter } from "./routes/team-member.routes.js";
import { createFaqRouter } from "./routes/faq.routes.js";
import { createTestimonialRouter } from "./routes/testimonial.routes.js";
import { createClientRouter } from "./routes/client.routes.js";
import { createPublicPageRouter } from "./routes/public-page.routes.js";
import { createPublicSearchRouter } from "./routes/public-search.routes.js";
import { createPublicBlogRouter } from "./routes/public-blog.routes.js";
import { createJobOpeningRouter } from "./routes/job-opening.routes.js";
import { createContactManagementRouter } from "./routes/contact-management.routes.js";
import { createPublicContactRouter } from "./routes/public-contact.routes.js";
import { createBlockRouter } from "./routes/block.routes.js";
import { createPageRouter } from "./routes/page.routes.js";
import { createMediaLibraryRouter } from "./routes/media-library.routes.js";
import { createMediaUploadRouter } from "./routes/media-upload.routes.js";
import { mountReadiness } from "./health/readiness.router.js";
import { mountOpenApi } from "./docs/openapi.router.js";
import express, { type Express } from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";

import { env } from "./config/env.js";
import { corsOptions } from "./config/cors.js";
import { createTrustProxy } from "./config/trusted-proxy.js";

import { requestLoggerMiddleware } from "./middlewares/request-logger.middleware.js";

import { notFoundMiddleware } from "./middlewares/not-found.middleware.js";

import { errorMiddleware } from "./middlewares/error.middleware.js";

import { apiRouter } from "./routes/index.js";
import { createAuthRouter } from "./routes/auth.routes.js";
import { createSessionManagementRouter } from "./routes/session-management.routes.js";
import { createSystemSettingRouter } from "./routes/system-setting.routes.js";

export function createApp(): Express {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", createTrustProxy(env.TRUSTED_PROXY_IPS));

  app.use(requestLoggerMiddleware);
  app.use(processMetrics.middleware);
  app.use("/api/v1/admin", (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  app.use("/api/v1/admin", auditCapture.middleware);

  app.use(helmet());

  // Also vary denied and origin-less responses; CORS middleware may skip them.
  app.use((_req, res, next) => {
    res.vary("Origin");
    next();
  });
  app.use(cors(corsOptions));
  app.use("/api/v1/auth", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  // Contact has a smaller, JSON-only body parser and limits attempts before parsing.
  app.use("/api/v1", createPublicAnalyticsRouter());
  app.use("/api/v1", createPublicContactRouter());
  app.use("/api/v1", createPublicJobApplicationRouter());
  app.use("/api/v1/admin/job-applications", (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });

  app.use("/api/v1/admin/job-openings", (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  app.use("/api/v1/admin/contact-submissions", (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });

  app.use(
    express.json({
      limit: env.BODY_LIMIT,
    }),
  );

  app.use(
    express.urlencoded({
      extended: false,
      limit: env.BODY_LIMIT,
    }),
  );

  app.use(cookieParser());
  app.use("/api/v1/auth", createAuthRouter());
  app.use("/api/v1", createSessionManagementRouter());
  app.use("/api/v1/admin/settings", createSystemSettingRouter());

  app.use(apiRouter);

  mountReadiness(app);
  mountOpenApi(app);

  app.use("/api/v1", createMediaUploadRouter());
  app.use("/api/v1", createMediaLibraryRouter());
  app.use("/api/v1", createPageRouter());
  app.use("/api/v1", createServiceRouter());
  app.use("/api/v1", createBlogPostRouter());
  app.use("/api/v1", createContactManagementRouter());
  app.use("/api/v1", createJobOpeningRouter());
  app.use("/api/v1", createNavigationRouter());
  app.use("/api/v1", createSiteConfigurationRouter());
  app.use("/api/v1", createSiteLegalConsentRouter());
  app.use("/api/v1", createPublicSiteRouter());
  app.use("/api/v1", createJobApplicationManagementRouter());
  app.use("/api/v1", createBlogAuthorRouter());
  app.use("/api/v1", createBlogCategoryRouter());
  app.use("/api/v1", createBlogTagRouter());
  app.use("/api/v1", createBlogRelationshipsRouter());
  app.use("/api/v1", createBlogPublicationRouter());
  app.use("/api/v1", createProjectRouter());
  app.use("/api/v1", createCaseStudyRouter());
  app.use("/api/v1", createTeamMemberRouter());
  app.use("/api/v1", createFaqRouter());
  app.use("/api/v1", createTestimonialRouter());
  app.use("/api/v1", createClientRouter());
  app.use("/api/v1", createBlockRouter());
  app.use("/api/v1", createPublicPageRouter());
  app.use("/api/v1", createPublicSearchRouter());
  app.use("/api/v1", createPublicBlogRouter());
  app.use("/api/v1", createAuditLogRouter());
  app.use("/api/v1", createAnalyticsReportRouter());
  app.use("/api/v1", createMonitoringRouter());
  app.use(notFoundMiddleware);

  app.use(errorMiddleware);

  return app;
}
