import axios from "axios";
import type { AxiosAdapter } from "axios";
import type { z } from "zod";
import { env } from "@/config/env";
import { ApiError, normalizeApiError, parseRequestId } from "./api-error";

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  data?: unknown;
  params?: Record<string, string | number | boolean | undefined>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}
function isValidEndpoint(endpoint: string): boolean {
  return (
    /^\/[a-zA-Z0-9._~-]+(?:\/[a-zA-Z0-9._~-]+)*$/.test(endpoint) &&
    endpoint.split("/").every((segment) => segment !== "." && segment !== "..")
  );
}
export function createApiClient(adapter?: AxiosAdapter) {
  const transport = axios.create({
    baseURL: env.apiBaseUrl,
    timeout: 15_000,
    withCredentials: true,
    withXSRFToken: false,
    allowAbsoluteUrls: false,
    ...(adapter ? { adapter } : {}),
  });
  transport.interceptors.request.use((config) => {
    config.headers.set("Accept", "application/json");
    return config;
  });
  transport.interceptors.response.use(
    (response) => response,
    (error: unknown) => Promise.reject(normalizeApiError(error)),
  );
  async function request<T>(
    endpoint: string,
    schema: z.ZodType<T>,
    options: ApiRequestOptions = {},
  ): Promise<T> {
    if (!isValidEndpoint(endpoint))
      throw new ApiError({
        kind: "unexpected",
        code: "INVALID_ENDPOINT",
        message: "Invalid API endpoint.",
      });
    try {
      const response = await transport.request<unknown>({
        url: endpoint,
        method: options.method ?? "GET",
        ...(options.data !== undefined ? { data: options.data } : {}),
        ...(options.params ? { params: options.params } : {}),
        ...(options.headers ? { headers: options.headers } : {}),
        ...(options.signal ? { signal: options.signal } : {}),
      });
      const result = schema.safeParse(response.status === 204 ? undefined : response.data);
      if (!result.success)
        throw new ApiError({
          kind: "invalid-response",
          code: "INVALID_API_RESPONSE",
          status: response.status,
          requestId: parseRequestId(response.headers["x-request-id"]),
          message: "The API returned an unexpected response.",
        });
      return result.data;
    } catch (error) {
      throw normalizeApiError(error);
    }
  }
  return Object.freeze({ request });
}
export const apiClient = createApiClient();
