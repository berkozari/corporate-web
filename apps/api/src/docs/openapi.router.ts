import type { Express, RequestHandler } from "express";

import helmet from "helmet";
import swaggerUi from "swagger-ui-express";

import { env } from "../config/env.js";

import { openApiDocument } from "./openapi.spec.js";

const noStoreMiddleware: RequestHandler = (_request, response, next) => {
  response.setHeader("Cache-Control", "no-store");

  next();
};

export function mountOpenApi(app: Express, enabled = env.NODE_ENV === "development"): void {
  if (!enabled) {
    return;
  }

  app.get("/openapi.json", (_request, response) => {
    response.setHeader("Cache-Control", "no-store");

    response.status(200).json(openApiDocument);
  });

  app.use(
    "/api-docs",

    helmet.contentSecurityPolicy({
      directives: {
        defaultSrc: ["'none'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
        fontSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'none'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: null,
      },
    }),

    noStoreMiddleware,

    swaggerUi.serve,

    swaggerUi.setup(openApiDocument, {
      customSiteTitle: "Corporate Web API Documentation",

      swaggerOptions: {
        validatorUrl: null,
        persistAuthorization: false,
        supportedSubmitMethods: ["get"],
        docExpansion: "list",
      },
    }),
  );
}
