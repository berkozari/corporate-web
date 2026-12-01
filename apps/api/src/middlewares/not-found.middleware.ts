import type { RequestHandler } from "express";

import { AppError } from "../utils/app-error.js";

export const notFoundMiddleware: RequestHandler = (_request, _response, next) => {
  next(new AppError("The requested resource was not found", 404, "RESOURCE_NOT_FOUND"));
};
