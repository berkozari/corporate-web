import { monitoringResponseSchema } from "@corporate-web/contracts";
import { authenticatedRequest } from "@/services/api/authenticated-api";
export function getMonitoring(signal: AbortSignal) {
  return authenticatedRequest("/admin/monitoring", monitoringResponseSchema, { signal });
}
