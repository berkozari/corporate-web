import type { ErrorRequestHandler } from "express";

import { ZodError } from "zod";

import { RequestValidationError } from "../errors/request-validation.error.js";
import { logger } from "../lib/logger.js";
import { AppError } from "../utils/app-error.js";
import { normalizeError } from "../utils/normalize-error.js";
import { getSafeErrorMessage } from "../utils/safe-error-message.js";

export const errorMiddleware: ErrorRequestHandler = (error: unknown, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  const requestId = response.getHeader("X-Request-Id");

  if (error instanceof RequestValidationError) {
    response.status(error.statusCode).json({
      success: false,
      error: {
        code: error.code,
        message: error.message,
        details: error.details,
        requestId,
      },
    });

    return;
  }

  error = normalizeError(error);

  if (error instanceof AppError) {
    if (error.statusCode >= 500) {
      logger.error(
        {
          requestId,
          statusCode: error.statusCode,
          errorCode: error.code,
        },
        "Application server error",
      );
    }

    response.status(error.statusCode).json({
      success: false,
      error: {
        code: error.code,
        message: getSafeErrorMessage(error.statusCode, error.message),
        requestId,
      },
    });

    return;
  }

  if (error instanceof ZodError) {
    response.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed",
        requestId,
      },
    });

    return;
  }

  if (error instanceof Error && "type" in error && error.type === "entity.parse.failed") {
    response.status(400).json({
      success: false,
      error: {
        code: "INVALID_JSON",
        message: "Invalid JSON request body",
        requestId,
      },
    });

    return;
  }

  if (error instanceof Error && "type" in error && error.type === "entity.too.large") {
    response.status(413).json({
      success: false,
      error: {
        code: "PAYLOAD_TOO_LARGE",
        message: "Request body exceeds the allowed size",
        requestId,
      },
    });

    return;
  }

  if (
    error instanceof Error &&
    "type" in error &&
    (error.type === "encoding.unsupported" || error.type === "charset.unsupported")
  ) {
    response.status(415).json({
      success: false,
      error: {
        code: "UNSUPPORTED_MEDIA_TYPE",
        message: "Unsupported request encoding or charset",
        requestId,
      },
    });
    return;
  }

  if (
    error instanceof Error &&
    "type" in error &&
    (error.type === "request.aborted" || error.type === "request.size.invalid")
  ) {
    response.status(400).json({
      success: false,
      error: {
        code: "BAD_REQUEST",
        message: "Invalid request body",
        requestId,
      },
    });
    return;
  }

  if (error instanceof URIError && "status" in error && error.status === 400) {
    response.status(400).json({
      success: false,
      error: {
        code: "BAD_REQUEST",
        message: "Invalid request path",
        requestId,
      },
    });
    return;
  }

  logger.error(
    {
      requestId,
      errorName: error instanceof Error ? error.name : "UnknownError",
    },
    "Unhandled application error",
  );

  response.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred",
      requestId,
    },
  });
};
