import type { Express, RequestHandler } from "express";

import { AppError } from "../utils/app-error.js";
import { sendSuccess } from "../utils/api-response.js";

import { checkReadiness, type ReadinessResult } from "./readiness.service.js";

type ReadinessCheck = () => Promise<ReadinessResult>;

export function createReadinessHandler(check: ReadinessCheck = checkReadiness): RequestHandler {
  return async (_request, response, next) => {
    response.setHeader("Cache-Control", "no-store");

    try {
      const result = await check();

      if (!result.ready) {
        next(new AppError("Service temporarily unavailable", 503, "SERVICE_UNAVAILABLE"));

        return;
      }

      sendSuccess(response, {
        status: "ready",
      });
    } catch (error) {
      next(error);
    }
  };
}

export function mountReadiness(app: Express): void {
  app.get("/api/v1/health/ready", createReadinessHandler());
}
