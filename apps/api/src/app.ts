import { mountReadiness } from "./health/readiness.router.js";
import { mountOpenApi } from "./docs/openapi.router.js";
import express, { type Express } from "express";
import cors from "cors";
import helmet from "helmet";

import { env } from "./config/env.js";
import { corsOptions } from "./config/cors.js";

import { requestLoggerMiddleware } from "./middlewares/request-logger.middleware.js";

import { notFoundMiddleware } from "./middlewares/not-found.middleware.js";

import { errorMiddleware } from "./middlewares/error.middleware.js";

import { apiRouter } from "./routes/index.js";

export function createApp(): Express {
  const app = express();

  app.disable("x-powered-by");

  app.use(requestLoggerMiddleware);

  app.use(helmet());

  app.use(cors(corsOptions));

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

  app.use(apiRouter);

  mountReadiness(app);
  mountOpenApi(app);

  app.use(notFoundMiddleware);

  app.use(errorMiddleware);

  return app;
}
