import { auditLogListResponseSchema } from "@corporate-web/contracts";
import { authenticatedRequest } from "@/services/api/authenticated-api";
export interface AuditFilters {
  actorId: string;
  requestId: string;
  method: string;
  permission: string;
}
export function listAuditLogs(page: number, filters: AuditFilters, signal: AbortSignal) {
  return authenticatedRequest("/admin/audit-logs", auditLogListResponseSchema, {
    params: {
      page,
      limit: 20,
      actorId: filters.actorId || undefined,
      requestId: filters.requestId || undefined,
      method: filters.method || undefined,
      permission: filters.permission || undefined,
    },
    signal,
  });
}
