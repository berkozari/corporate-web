import type { SystemHealthJob, SystemHealthResult } from "@corporate-web/contracts";

import { systemHealthResultSchema } from "@corporate-web/contracts";

export function processSystemHealth(job: SystemHealthJob): SystemHealthResult {
  return systemHealthResultSchema.parse({
    status: "ok",
    correlationId: job.correlationId,
    processedAt: new Date().toISOString(),
  });
}
