import { describe, expect, it } from "vitest";

import { healthResponseSchema } from "../../src/index.js";

const validResponse = {
  success: true,
  data: {
    status: "ok",
    service: "corporate-web-api",
    version: "v1",
    timestamp: "2026-12-01T12:00:00.000Z",
    uptime: 10,
  },
};

describe("Health response contract", () => {
  it("accepts a valid health response", () => {
    expect(healthResponseSchema.safeParse(validResponse).success).toBe(true);
  });

  it("rejects a negative uptime", () => {
    expect(
      healthResponseSchema.safeParse({
        ...validResponse,
        data: {
          ...validResponse.data,
          uptime: -1,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects an invalid timestamp", () => {
    expect(
      healthResponseSchema.safeParse({
        ...validResponse,
        data: {
          ...validResponse.data,
          timestamp: "invalid",
        },
      }).success,
    ).toBe(false);
  });
});
