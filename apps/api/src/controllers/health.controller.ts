import type { RequestHandler } from "express";

import type { HealthResponse } from "@corporate-web/contracts";

import { getLiveness } from "../services/health.service.js";

export const livenessController: RequestHandler = (_request, response) => {
  const body: HealthResponse = {
    success: true,
    data: getLiveness(),
  };

  response.setHeader("Cache-Control", "no-store");

  response.status(200).json(body);
};
