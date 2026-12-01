import { randomUUID } from "node:crypto";

import { pinoHttp } from "pino-http";

import { logger } from "../lib/logger.js";

export const requestLoggerMiddleware = pinoHttp({
  logger,

  genReqId: (_request, response) => {
    const requestId = randomUUID();

    response.setHeader("X-Request-Id", requestId);

    return requestId;
  },

  serializers: {
    req(request) {
      return {
        id: request.id,
        method: request.method,
        url: request.url?.split("?")[0],
      };
    },

    res(response) {
      return {
        statusCode: response.statusCode,
      };
    },
  },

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
