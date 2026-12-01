import { describe, expect, it } from "vitest";

import { UnrecoverableError } from "bullmq";

import {
  SYSTEM_HEALTH_JOB_NAME,
  systemHealthResultSchema,
  type SystemHealthJob,
} from "@corporate-web/contracts";

import { processSystemHealth } from "../../src/processors/system/health.processor.js";

import { processJob } from "../../src/processors/registry.js";

const validJob: SystemHealthJob = {
  schemaVersion: 1,
  type: SYSTEM_HEALTH_JOB_NAME,
  correlationId: "550e8400-e29b-41d4-a716-446655440000",
  createdAt: "2026-12-01T12:00:00.000Z",
  payload: {
    message: "Test job",
  },
};

describe("System health processor", () => {
  it("returns a valid result", () => {
    const result = processSystemHealth(validJob);

    expect(systemHealthResultSchema.safeParse(result).success).toBe(true);
  });

  it("preserves correlation ID", () => {
    const result = processSystemHealth(validJob);

    expect(result.correlationId).toBe(validJob.correlationId);
  });
});

describe("Job processor registry", () => {
  it("dispatches a supported job", () => {
    const result = processJob(SYSTEM_HEALTH_JOB_NAME, validJob);

    expect(result.status).toBe("ok");
  });

  it("rejects an unknown job name", () => {
    expect(() => processJob("unknown", validJob)).toThrow(UnrecoverableError);
  });

  it("rejects an invalid payload", () => {
    expect(() => processJob(SYSTEM_HEALTH_JOB_NAME, {})).toThrow(UnrecoverableError);
  });

  it("rejects an unsupported schema version", () => {
    expect(() =>
      processJob(SYSTEM_HEALTH_JOB_NAME, {
        ...validJob,
        schemaVersion: 2,
      }),
    ).toThrow(UnrecoverableError);
  });

  it("rejects an invalid payload type", () => {
    expect(() => processJob(SYSTEM_HEALTH_JOB_NAME, null)).toThrow(UnrecoverableError);
  });
});
