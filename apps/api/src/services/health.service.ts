import type { HealthData } from "@corporate-web/contracts";

import { APP_NAME, API_VERSION } from "../constants/app.js";

export function getLiveness(): HealthData {
  return {
    status: "ok",
    service: APP_NAME,
    version: API_VERSION,
    timestamp: new Date().toISOString(),
    uptime: Math.floor(process.uptime()),
  };
}
