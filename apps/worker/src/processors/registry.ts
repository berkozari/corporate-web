import { UnrecoverableError } from "bullmq";

import {
  SYSTEM_HEALTH_JOB_NAME,
  systemHealthJobSchema,
  type SystemHealthResult,
} from "@corporate-web/contracts";

import { processSystemHealth } from "./system/health.processor.js";

const processorRegistry = {
  [SYSTEM_HEALTH_JOB_NAME]: (data: unknown): SystemHealthResult => {
    const result = systemHealthJobSchema.safeParse(data);

    if (!result.success) {
      throw new UnrecoverableError("Invalid system health job payload");
    }

    return processSystemHealth(result.data);
  },
};

export function processJob(name: string, data: unknown): SystemHealthResult {
  if (name !== SYSTEM_HEALTH_JOB_NAME) {
    throw new UnrecoverableError("Unsupported job type");
  }

  return processorRegistry[name](data);
}
