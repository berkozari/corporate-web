import { sessionService } from "@/features/auth/services/session.service";
import type { z } from "zod";
import { currentUserResponseSchema } from "@corporate-web/contracts";

import { authStore } from "@/stores/auth.store";
import { apiClient, type ApiRequestOptions } from "./api-client";
import { ApiError } from "./api-error";

function staleRequestError() {
  return new ApiError({
    kind: "cancelled",
    code: "AUTH_STATE_CHANGED",
    message: "The authentication state has changed.",
  });
}

export function createAuthenticatedRequest(client = apiClient, store = authStore) {
  return async function request<T>(
    endpoint: string,
    schema: z.ZodType<T>,
    options: Omit<ApiRequestOptions, "headers"> = {},
  ): Promise<T> {
    const { status, session, generation } = store.getState();

    if (status !== "authenticated" || !session || session.expiresAt <= Date.now()) {
      throw new ApiError({
        kind: "http",
        status: 401,
        code: "AUTHENTICATION_REQUIRED",
        message: "An authenticated session is required.",
      });
    }

    try {
      const result = await client.request(endpoint, schema, {
        ...options,
        headers: {
          Authorization: "Bearer " + session.accessToken,
        },
      });

      if (store.getState().generation !== generation) {
        throw staleRequestError();
      }

      return result;
    } catch (error) {
      if (store.getState().generation !== generation) {
        throw staleRequestError();
      }

      throw error;
    }
  };
}

const rawRequest = createAuthenticatedRequest();

export async function authenticatedRequest<T>(
  endpoint: string,
  schema: z.ZodType<T>,
  options: Omit<ApiRequestOptions, "headers"> = {},
): Promise<T> {
  if (!sessionService.observeBoundary()) {
    throw staleRequestError();
  }

  const before = authStore.getState();
  const scope = before.session?.scopeId;

  function assertScope() {
    if (
      !sessionService.observeBoundary() ||
      authStore.getState().session?.scopeId !== scope ||
      authStore.getState().status !== "authenticated"
    ) {
      throw staleRequestError();
    }

    options.signal?.throwIfAborted();
  }

  if (before.session && before.status === "authenticated") {
    if (before.session.expiresAt <= Date.now() + 30_000) {
      await sessionService.refreshSession();
      assertScope();
    }
  }

  let result: T;

  try {
    result = await rawRequest(endpoint, schema, options);
  } catch (error) {
    const canRecover =
      (options.method ?? "GET") === "GET" &&
      error instanceof ApiError &&
      error.status === 401 &&
      scope !== undefined;

    if (!canRecover) throw error;

    assertScope();
    await sessionService.refreshSession();
    assertScope();

    result = await rawRequest(endpoint, schema, options);
  }

  assertScope();

  return result;
}

export async function getCurrentUser(signal?: AbortSignal) {
  const response = await authenticatedRequest(
    "/users/me",
    currentUserResponseSchema,
    signal ? { signal } : {},
  );

  return response.data;
}
