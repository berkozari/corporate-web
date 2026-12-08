import { QueryClient } from "@tanstack/react-query";

import { ApiError } from "@/services/api/api-error";

export const QUERY_STALE_TIME = 30_000;
export const QUERY_GC_TIME = 5 * 60 * 1000;
export const QUERY_MAX_RETRIES = 2;

const retryableStatuses = new Set([500, 502, 503, 504]);

export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= QUERY_MAX_RETRIES) return false;

  if (!(error instanceof ApiError)) return false;

  if (error.kind === "network" || error.kind === "timeout") {
    return true;
  }

  return error.kind === "http" && error.status !== null && retryableStatuses.has(error.status);
}

export function queryRetryDelay(attemptIndex: number): number {
  return Math.min(1000 * 2 ** attemptIndex, 10_000);
}

export function createAdminQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: QUERY_STALE_TIME,
        gcTime: QUERY_GC_TIME,
        retry: shouldRetryQuery,
        retryDelay: queryRetryDelay,
        refetchOnWindowFocus: false,
        refetchOnReconnect: true,
        refetchOnMount: true,
      },
      mutations: {
        retry: false,
        networkMode: "always",
      },
    },
  });
}

export const queryClient = createAdminQueryClient();
