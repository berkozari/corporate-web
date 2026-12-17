import { analyticsReportResponseSchema, type AnalyticsReportQuery } from "@corporate-web/contracts";
import { authenticatedRequest } from "@/services/api/authenticated-api";
export function getAnalyticsReport(query: AnalyticsReportQuery, signal: AbortSignal) {
  return authenticatedRequest("/admin/analytics/report", analyticsReportResponseSchema, {
    params: query,
    signal,
  });
}
