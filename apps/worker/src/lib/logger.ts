import pino from "pino";

import { env } from "../config/env.js";

export const logger = pino({
  name: "corporate-web-worker",

  level: env.NODE_ENV === "test" ? "silent" : env.LOG_LEVEL,

  base: {
    service: "corporate-web-worker",
    environment: env.NODE_ENV,
  },

  timestamp: pino.stdTimeFunctions.isoTime,

  redact: {
    paths: ["password", "redis.password", "accessToken", "refreshToken"],
    censor: "[REDACTED]",
  },
});
