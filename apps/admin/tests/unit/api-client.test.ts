import { AxiosError, AxiosHeaders, CanceledError } from "axios";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { parseAdminEnvironment } from "@/config/env";
import { createApiClient } from "@/services/api/api-client";
import { normalizeApiError } from "@/services/api/api-error";

const requestId = "550e8400-e29b-41d4-a716-446655440000";

const schema = z.object({
  success: z.literal(true),
  data: z.string(),
});

describe("Admin environment", () => {
  it("provides a same-origin default", () => {
    expect(parseAdminEnvironment({}).apiBaseUrl).toBe("/api/v1");
  });

  it("accepts the configured API path", () => {
    expect(
      parseAdminEnvironment({
        VITE_API_BASE_URL: "/api/v1",
      }).apiBaseUrl,
    ).toBe("/api/v1");
  });

  it("rejects an external API URL", () => {
    expect(() =>
      parseAdminEnvironment({
        VITE_API_BASE_URL: "https://example.com/api/v1",
      }),
    ).toThrow();
  });
});

describe("API client", () => {
  it("validates successful responses and configuration", async () => {
    const client = createApiClient(async (config) => {
      expect(config.baseURL).toBe("/api/v1");
      expect(config.timeout).toBe(15000);
      expect(config.withCredentials).toBe(true);
      expect(config.headers.get("Accept")).toBe("application/json");

      return {
        config,
        status: 200,
        statusText: "OK",
        headers: new AxiosHeaders(),
        data: { success: true, data: "hello" },
      };
    });

    await expect(client.request("/health", schema)).resolves.toEqual({
      success: true,
      data: "hello",
    });
  });

  it.each([
    "https://example.com",
    "//example.com",
    "/../health",
    "/settings/../../health",
    "/%2e%2e/health",
  ])("rejects invalid endpoint: %s", async (endpoint) => {
    const adapter = vi.fn();
    const client = createApiClient(adapter);

    await expect(client.request(endpoint, schema)).rejects.toMatchObject({
      code: "INVALID_ENDPOINT",
    });

    expect(adapter).not.toHaveBeenCalled();
  });

  it("supports no-content responses", async () => {
    const client = createApiClient(async (config) => ({
      config,
      status: 204,
      statusText: "No Content",
      headers: new AxiosHeaders(),
      data: "",
    }));

    await expect(
      client.request("/sessions/example", z.undefined(), {
        method: "DELETE",
      }),
    ).resolves.toBeUndefined();
  });

  it("rejects unexpected response shapes", async () => {
    const client = createApiClient(async (config) => ({
      config,
      status: 200,
      statusText: "OK",
      headers: new AxiosHeaders({
        "x-request-id": requestId,
      }),
      data: { unexpected: true },
    }));

    await expect(client.request("/health", schema)).rejects.toMatchObject({
      kind: "invalid-response",
      code: "INVALID_API_RESPONSE",
      requestId,
    });
  });

  it("normalizes backend errors without exposing raw details", async () => {
    const client = createApiClient(async (config) => {
      throw new AxiosError("Private information", "ERR_BAD_REQUEST", config, undefined, {
        config,
        status: 400,
        statusText: "Bad Request",
        headers: new AxiosHeaders(),
        data: {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Private information",
            requestId,
            details: [],
          },
        },
      });
    });

    await expect(client.request("/health", schema)).rejects.toMatchObject({
      kind: "http",
      code: "VALIDATION_ERROR",
      status: 400,
      requestId,
      message: "Please check the submitted information.",
    });
  });

  it("handles invalid HTTP error envelopes", async () => {
    const client = createApiClient(async (config) => {
      throw new AxiosError("Gateway error", "ERR_BAD_RESPONSE", config, undefined, {
        config,
        status: 503,
        statusText: "Service Unavailable",
        headers: new AxiosHeaders({
          "x-request-id": requestId,
        }),
        data: "<html>Gateway error</html>",
      });
    });

    await expect(client.request("/health", schema)).rejects.toMatchObject({
      kind: "http",
      code: "HTTP_503",
      status: 503,
      requestId,
    });
  });
});

describe("API error normalization", () => {
  it("normalizes timeouts", () => {
    expect(normalizeApiError(new AxiosError("timeout", "ECONNABORTED"))).toMatchObject({
      kind: "timeout",
      code: "REQUEST_TIMEOUT",
    });
  });

  it("normalizes network failures", () => {
    expect(normalizeApiError(new AxiosError("network", "ERR_NETWORK"))).toMatchObject({
      kind: "network",
      code: "NETWORK_ERROR",
    });
  });

  it("normalizes cancelled requests", () => {
    expect(normalizeApiError(new CanceledError())).toMatchObject({
      kind: "cancelled",
      code: "REQUEST_CANCELLED",
    });
  });

  it("does not expose unexpected exception messages", () => {
    expect(normalizeApiError(new Error("Private information"))).toMatchObject({
      kind: "unexpected",
      code: "UNEXPECTED_ERROR",
      message: "An unexpected error occurred.",
    });
  });
});
