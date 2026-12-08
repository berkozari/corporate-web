import {
  csrfResponseSchema,
  loginResponseSchema,
  refreshResponseSchema,
  type LoginRequest,
} from "@corporate-web/contracts";
import { z } from "zod";

import { apiClient } from "@/services/api/api-client";

export type CsrfPurpose = "login" | "session";

export function createAuthApi(client = apiClient) {
  async function getCsrfToken(purpose: CsrfPurpose) {
    const response = await client.request("/auth/csrf", csrfResponseSchema, {
      params: { purpose },
      headers: { "X-CSRF-Token": "fetch" },
    });

    return response.data.csrfToken;
  }

  async function login(input: LoginRequest, csrfToken: string) {
    const response = await client.request("/auth/login", loginResponseSchema, {
      method: "POST",
      data: input,
      headers: { "X-CSRF-Token": csrfToken },
    });

    return response.data;
  }

  async function refresh(csrfToken: string) {
    const response = await client.request("/auth/refresh", refreshResponseSchema, {
      method: "POST",
      headers: { "X-CSRF-Token": csrfToken },
    });

    return response.data;
  }

  async function logout(csrfToken: string) {
    await client.request("/auth/logout", z.undefined(), {
      method: "POST",
      headers: { "X-CSRF-Token": csrfToken },
    });
  }

  async function logoutAll(accessToken: string, csrfToken: string) {
    await client.request("/auth/logout-all", z.undefined(), {
      method: "POST",
      headers: {
        Authorization: "Bearer " + accessToken,
        "X-CSRF-Token": csrfToken,
      },
    });
  }

  return Object.freeze({
    getCsrfToken,
    login,
    refresh,
    logout,
    logoutAll,
  });
}

export const authApi = createAuthApi();
