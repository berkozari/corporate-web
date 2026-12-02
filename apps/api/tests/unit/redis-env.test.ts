import { describe, expect, it } from "vitest";

import { redisEnvSchema } from "../../src/config/redis.schema.js";

describe("Redis environment schema", () => {
  it.each([
    "redis://127.0.0.1:6382",
    "rediss://localhost:6380",
    "redis://user:password@localhost:6379",
  ])("accepts valid Redis URL: %s", (url) => {
    expect(
      redisEnvSchema.safeParse({
        REDIS_URL: url,
      }).success,
    ).toBe(true);
  });

  it.each(["", "invalid-url", "http://localhost:6379", "postgresql://localhost:5432", "redis://"])(
    "rejects invalid Redis URL: %s",
    (url) => {
      expect(
        redisEnvSchema.safeParse({
          REDIS_URL: url,
        }).success,
      ).toBe(false);
    },
  );

  it("requires REDIS_URL", () => {
    expect(redisEnvSchema.safeParse({}).success).toBe(false);
  });
});
