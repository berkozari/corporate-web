import { afterEach, describe, expect, it, vi } from "vitest";

import { createAdminQueryClient, queryRetryDelay, shouldRetryQuery } from "@/lib/query-client";
import { queryKeys } from "@/lib/query-keys";
import { ApiError } from "@/services/api/api-error";

const clients: ReturnType<typeof createAdminQueryClient>[] = [];

function createClient() {
  const client = createAdminQueryClient();
  clients.push(client);
  return client;
}

function httpError(status: number) {
  return new ApiError({
    kind: "http",
    status,
    code: `HTTP_${status}`,
    message: "Test error",
  });
}

afterEach(() => {
  for (const client of clients.splice(0)) {
    client.clear();
  }
});

describe("Query retry policy", () => {
  it.each(["network", "timeout"] as const)("retries transient %s errors", (kind) => {
    const error = new ApiError({
      kind,
      code: "TEST_ERROR",
      message: "Test error",
    });

    expect(shouldRetryQuery(0, error)).toBe(true);
  });

  it.each([500, 502, 503, 504])("retries HTTP %i", (status) => {
    expect(shouldRetryQuery(0, httpError(status))).toBe(true);
  });

  it.each([400, 401, 403, 404, 409, 422, 429])("does not retry HTTP %i", (status) => {
    expect(shouldRetryQuery(0, httpError(status))).toBe(false);
  });

  it.each(["cancelled", "invalid-response", "unexpected"] as const)(
    "does not retry %s errors",
    (kind) => {
      const error = new ApiError({
        kind,
        code: "TEST_ERROR",
        message: "Test error",
      });

      expect(shouldRetryQuery(0, error)).toBe(false);
    },
  );

  it("does not retry unknown errors", () => {
    expect(shouldRetryQuery(0, new Error("Unknown"))).toBe(false);
  });

  it("enforces the maximum retry count", () => {
    const error = httpError(503);

    expect(shouldRetryQuery(0, error)).toBe(true);
    expect(shouldRetryQuery(1, error)).toBe(true);
    expect(shouldRetryQuery(2, error)).toBe(false);
  });

  it("uses bounded exponential backoff", () => {
    expect(queryRetryDelay(0)).toBe(1000);
    expect(queryRetryDelay(1)).toBe(2000);
    expect(queryRetryDelay(20)).toBe(10_000);
  });
});

describe("Query client configuration", () => {
  it("provides the expected default options", () => {
    const client = createClient();
    const options = client.getDefaultOptions();

    expect(options.queries).toMatchObject({
      staleTime: 30_000,
      gcTime: 300_000,
      retry: shouldRetryQuery,
      retryDelay: queryRetryDelay,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      refetchOnMount: true,
    });

    expect(options.mutations).toMatchObject({
      retry: false,
      networkMode: "always",
    });
  });

  it("separates public and session query keys", () => {
    expect(queryKeys.public.health).toEqual(["public", "api-health"]);

    expect(queryKeys.session.scope("a")).not.toEqual(queryKeys.session.scope("b"));
  });

  it("isolates independent query client caches", () => {
    const first = createClient();
    const second = createClient();

    const key = queryKeys.session.scope("test-session");

    first.setQueryData(key, { value: "private" });

    expect(second.getQueryData(key)).toBeUndefined();

    first.clear();

    expect(first.getQueryData(key)).toBeUndefined();
  });

  it("actually retries a transient query failure", async () => {
    const client = createClient();

    const queryFn = vi.fn(async () => "ok").mockRejectedValueOnce(httpError(503));

    await expect(
      client.fetchQuery({
        queryKey: ["test", "retry"],
        queryFn,
        retryDelay: 0,
      }),
    ).resolves.toBe("ok");

    expect(queryFn).toHaveBeenCalledTimes(2);
  });

  it("actually rejects unauthorized queries without retry", async () => {
    const client = createClient();

    const queryFn = vi.fn(async () => {
      throw httpError(401);
    });

    await expect(
      client.fetchQuery({
        queryKey: ["test", "unauthorized"],
        queryFn,
        retryDelay: 0,
      }),
    ).rejects.toMatchObject({ status: 401 });

    expect(queryFn).toHaveBeenCalledTimes(1);
  });
});
