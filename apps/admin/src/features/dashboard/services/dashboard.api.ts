import { authSessionListResponseSchema, type AuthSessionSummary } from "@corporate-web/contracts";
import { z } from "zod";
import { apiClient } from "@/services/api/api-client";
import { authenticatedRequest } from "@/services/api/authenticated-api";
export const readinessResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.strictObject({ status: z.literal("ready") }),
});
export function getReadiness(signal: AbortSignal) {
  return apiClient.request("/health/ready", readinessResponseSchema, { signal });
}
export function listSessions(page: number, signal: AbortSignal) {
  return authenticatedRequest("/auth/sessions", authSessionListResponseSchema, {
    params: { page, limit: 10 },
    signal,
  });
}
export function otherSessionId(session: Pick<AuthSessionSummary, "id" | "isCurrent">): string {
  if (session.isCurrent) throw new Error("Use sign out for the current session.");
  return z.uuid().parse(session.id);
}
export function revokeSession(session: AuthSessionSummary) {
  return authenticatedRequest("/auth/sessions/" + otherSessionId(session), z.undefined(), {
    method: "DELETE",
  });
}
