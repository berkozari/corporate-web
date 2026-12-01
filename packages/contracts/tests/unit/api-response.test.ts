import { describe, expect, it } from "vitest";
import { z } from "zod";

import { apiErrorResponseSchema, createApiSuccessSchema } from "../../src/index.js";

describe("API response contracts", () => {
  const successSchema = createApiSuccessSchema(
    z.object({
      id: z.string(),
    }),
  );

  it("accepts a valid success response", () => {
    expect(
      successSchema.safeParse({
        success: true,
        data: { id: "123" },
      }).success,
    ).toBe(true);
  });

  it("rejects an invalid success payload", () => {
    expect(
      successSchema.safeParse({
        success: true,
        data: { id: 123 },
      }).success,
    ).toBe(false);
  });

  it("accepts a valid error response", () => {
    expect(
      apiErrorResponseSchema.safeParse({
        success: false,
        error: {
          code: "RESOURCE_NOT_FOUND",
          message: "Resource not found",
          requestId: "550e8400-e29b-41d4-a716-446655440000",
        },
      }).success,
    ).toBe(true);
  });

  it("rejects an invalid request ID", () => {
    expect(
      apiErrorResponseSchema.safeParse({
        success: false,
        error: {
          code: "ERROR",
          message: "Error",
          requestId: "invalid",
        },
      }).success,
    ).toBe(false);
  });
});
