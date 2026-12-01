import { describe, expect, it } from "vitest";

import { envSchema } from "../../src/config/env.schema.js";

describe("Worker environment", () => {
  it("provides valid defaults", () => {
    const result = envSchema.parse({});

    expect(result.REDIS_HOST).toBe("127.0.0.1");

    expect(result.REDIS_PORT).toBe(6382);

    expect(result.WORKER_CONCURRENCY).toBe(2);
  });

  it("rejects an invalid Redis port", () => {
    expect(
      envSchema.safeParse({
        REDIS_PORT: "99999",
      }).success,
    ).toBe(false);
  });

  it("rejects invalid concurrency", () => {
    expect(
      envSchema.safeParse({
        WORKER_CONCURRENCY: "0",
      }).success,
    ).toBe(false);
  });

  it("rejects an invalid queue prefix", () => {
    expect(
      envSchema.safeParse({
        QUEUE_PREFIX: "invalid:prefix",
      }).success,
    ).toBe(false);
  });

  it("rejects an invalid shutdown timeout", () => {
    expect(
      envSchema.safeParse({
        SHUTDOWN_TIMEOUT_MS: "-1",
      }).success,
    ).toBe(false);
  });
});
