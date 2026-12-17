import { randomUUID } from "node:crypto";

import { pinoHttp } from "pino-http";

import { logger } from "../lib/logger.js";
import { safeHttpSerializers } from "../lib/safe-http-serializers.js";

export function createRequestLoggerMiddleware(baseLogger = logger) {
  return pinoHttp({
    logger: baseLogger,

    genReqId: (_request, response) => {
      const requestId = randomUUID();

      response.setHeader("X-Request-Id", requestId);

      return requestId;
    },

    // Never serialize user-controlled URLs, raw headers or error messages/stacks.
    serializers: safeHttpSerializers,
    customSuccessMessage: () => "request completed",
    customErrorMessage: () => "request errored",

    customLogLevel: (_request, response, error) => {
      if (error || response.statusCode >= 500) {
        return "error";
      }

      if (response.statusCode >= 400) {
        return "warn";
      }

      return "info";
    },
  });
}

export const requestLoggerMiddleware = createRequestLoggerMiddleware();
