import pino from "pino";

import { env } from "../config/env.js";
import { APP_NAME } from "../constants/app.js";

export const logger = pino({
  name: APP_NAME,

  level: env.NODE_ENV === "test" ? "silent" : env.LOG_LEVEL,

  base: {
    service: APP_NAME,
    environment: env.NODE_ENV,
  },

  timestamp: pino.stdTimeFunctions.isoTime,

  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "res.headers['set-cookie']",
      "password",
      "accessToken",
      "refreshToken",
    ],
    censor: "[REDACTED]",
  },
});
