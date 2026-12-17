import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  connect: vi.fn(async () => {}),
  eval: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  disconnect: vi.fn(),
  on: vi.fn(),
}));
vi.mock("ioredis", () => ({
  Redis: class {
    constructor() {
      return mocks;
    }
  },
}));
vi.mock("../../src/config/env.js", () => ({
  env: { REDIS_URL: "redis://127.0.0.1:6382", AUTH_CSRF_SECRET: "ab".repeat(32) },
}));
import {
  createLoginAttemptLimiter,
  consumePageRequests,
  consumeCsrfRequest,
} from "../../src/lib/login-rate-limit.js";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.eval.mockResolvedValue(0);
});

describe("Redis rate limit adapter", () => {
  it("normalizes identities and uses HMAC keys rather than raw identifiers", async () => {
    const limit = createLoginAttemptLimiter("redis://127.0.0.1:6382");
    await expect(limit("192.0.2.1", " Person@EXAMPLE.invalid ")).resolves.toBe(0);
    await expect(limit("::ffff:192.0.2.1", "person@example.invalid")).resolves.toBe(0);
    const args = mocks.eval.mock.calls[0];
    expect(args).toBeDefined();
    expect(args?.slice(1)).toEqual([
      2,
      expect.stringMatching(/^corporate-web:auth:limit:v1:login-ip:[a-f0-9]{64}$/),
      expect.stringMatching(/^corporate-web:auth:limit:v1:login-email:[a-f0-9]{64}$/),
      900,
      30,
      10,
    ]);
    expect(mocks.eval.mock.calls[1]?.slice(1)).toEqual(args?.slice(1));
    expect(JSON.stringify(args)).not.toContain("person@example.invalid");
    expect(mocks.disconnect).toHaveBeenCalledTimes(2);
  });
  it("preserves a nonzero retry delay", async () => {
    mocks.eval.mockResolvedValueOnce(42);
    await expect(consumeCsrfRequest("192.0.2.1")).resolves.toBe(42);
    expect(mocks.disconnect).toHaveBeenCalledOnce();
  });
  it.each(["invalid", -1, 0.5, null])("fails closed on invalid Redis result %s", async (value) => {
    mocks.eval.mockResolvedValueOnce(value);
    await expect(consumeCsrfRequest("192.0.2.1")).rejects.toMatchObject({
      statusCode: 503,
      code: "SERVICE_UNAVAILABLE",
    });
    expect(mocks.disconnect).toHaveBeenCalledOnce();
  });
  it("fails closed and disconnects when the Redis connection fails", async () => {
    mocks.connect.mockRejectedValueOnce(new Error("private fixture"));
    await expect(consumeCsrfRequest("192.0.2.1")).rejects.toMatchObject({
      statusCode: 503,
      message: "Service temporarily unavailable",
    });
    expect(mocks.eval).not.toHaveBeenCalled();
    expect(mocks.disconnect).toHaveBeenCalledOnce();
  });
  it("separates read and write quotas", async () => {
    await consumePageRequests("192.0.2.1", "fixture", true);
    await consumePageRequests("192.0.2.1", "fixture", false);
    expect(mocks.eval.mock.calls[0]?.slice(-2)).toEqual([60, 30]);
    expect(mocks.eval.mock.calls[1]?.slice(-2)).toEqual([600, 300]);
    expect(mocks.eval.mock.calls[0]?.[2]).not.toBe(mocks.eval.mock.calls[1]?.[2]);
  });
});
