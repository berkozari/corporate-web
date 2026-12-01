import { describe, expect, it } from "vitest";

import { systemHealthJobSchema, systemHealthResultSchema } from "../../src/index.js";

const validJob = {
  schemaVersion: 1,
  type: "system.health",
  correlationId: "550e8400-e29b-41d4-a716-446655440000",
  createdAt: "2026-12-01T12:00:00.000Z",
  payload: {
    message: "Smoke test",
  },
};

describe("System health job contract", () => {
  it("accepts a valid job", () => {
    expect(systemHealthJobSchema.safeParse(validJob).success).toBe(true);
  });

  it("rejects an unsupported schema version", () => {
    expect(
      systemHealthJobSchema.safeParse({
        ...validJob,
        schemaVersion: 2,
      }).success,
    ).toBe(false);
  });

  it("rejects an unknown job type", () => {
    expect(
      systemHealthJobSchema.safeParse({
        ...validJob,
        type: "unknown",
      }).success,
    ).toBe(false);
  });

  it("rejects an invalid correlation ID", () => {
    expect(
      systemHealthJobSchema.safeParse({
        ...validJob,
        correlationId: "invalid",
      }).success,
    ).toBe(false);
  });

  it("rejects an empty message", () => {
    expect(
      systemHealthJobSchema.safeParse({
        ...validJob,
        payload: { message: "" },
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected properties", () => {
    expect(
      systemHealthJobSchema.safeParse({
        ...validJob,
        unexpected: true,
      }).success,
    ).toBe(false);
  });

  it("accepts a valid job result", () => {
    expect(
      systemHealthResultSchema.safeParse({
        status: "ok",
        correlationId: validJob.correlationId,
        processedAt: validJob.createdAt,
      }).success,
    ).toBe(true);
  });
});
