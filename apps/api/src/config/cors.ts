import type { CorsOptions } from "cors";

import { env } from "./env.js";

export const corsOptions: CorsOptions = {
  origin(origin, callback) {
    if (!origin) {
      callback(null, false);
      return;
    }

    callback(null, env.CORS_ORIGINS.includes(origin));
  },

  credentials: true,

  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],

  allowedHeaders: ["Content-Type", "Authorization", "X-CSRF-Token", "X-Request-Id"],

  exposedHeaders: ["X-Request-Id"],

  maxAge: 600,
};
