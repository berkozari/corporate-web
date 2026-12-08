import { healthResponseSchema, type HealthData } from "@corporate-web/contracts";
import { apiClient } from "./api-client";
export async function getApiHealth(signal?: AbortSignal): Promise<HealthData> {
  const response = await apiClient.request(
    "/health",
    healthResponseSchema,
    signal ? { signal } : {},
  );
  return response.data;
}
