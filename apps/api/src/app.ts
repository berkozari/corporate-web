import { createServiceRouter } from "./routes/service.routes.js";
import { createProjectRouter } from "./routes/project.routes.js";
import { createCaseStudyRouter } from "./routes/case-study.routes.js";
import { createTeamMemberRouter } from "./routes/team-member.routes.js";
import { createFaqRouter } from "./routes/faq.routes.js";
import { createTestimonialRouter } from "./routes/testimonial.routes.js";
import { createClientRouter } from "./routes/client.routes.js";
import { createPublicPageRouter } from "./routes/public-page.routes.js";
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

  app.use(requestLoggerMiddleware);

  app.use(helmet());

  app.use(cors(corsOptions));
  app.use("/api/v1/auth", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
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
  app.set("trust proxy", false);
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
  app.use("/api/v1", createProjectRouter());
  app.use("/api/v1", createCaseStudyRouter());
  app.use("/api/v1", createTeamMemberRouter());
  app.use("/api/v1", createFaqRouter());
  app.use("/api/v1", createTestimonialRouter());
  app.use("/api/v1", createClientRouter());
  app.use("/api/v1", createBlockRouter());
  app.use("/api/v1", createPublicPageRouter());
  app.use(notFoundMiddleware);

  app.use(errorMiddleware);

  return app;
}
