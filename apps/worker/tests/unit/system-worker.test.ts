import { beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_HEALTH_JOB_NAME, SYSTEM_QUEUE_NAME } from "@corporate-web/contracts";
import type * as BullMQ from "bullmq";

const mocks = vi.hoisted(() => ({
  construct: vi.fn(),
  worker: { on: vi.fn(), close: vi.fn(async () => {}) },
  connection: { disconnect: vi.fn() },
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("bullmq", async (importOriginal) => {
  const actual = await importOriginal<typeof BullMQ>();
  return {
    ...actual,
    Worker: class {
      constructor(...args: unknown[]) {
        mocks.construct(...args);
        return mocks.worker;
      }
    },
  };
});
vi.mock("../../src/config/redis.js", () => ({ createWorkerConnection: () => mocks.connection }));
vi.mock("../../src/config/env.js", () => ({
  env: { QUEUE_PREFIX: "fixture", WORKER_CONCURRENCY: 2 },
}));
vi.mock("../../src/lib/logger.js", () => ({ logger: mocks.logger }));

import { createSystemWorker } from "../../src/queues/system.worker.js";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("system worker lifecycle", () => {
  it("creates a manually started worker and dispatches validated jobs", async () => {
    createSystemWorker();
    expect(mocks.construct).toHaveBeenCalledWith(SYSTEM_QUEUE_NAME, expect.any(Function), {
      connection: mocks.connection,
      prefix: "fixture",
      concurrency: 2,
      autorun: false,
    });
    const processor = mocks.construct.mock.calls[0]?.[1] as (job: {
      name: string;
      data: unknown;
    }) => Promise<unknown>;
    const correlationId = "550e8400-e29b-41d4-a716-446655440000";
    await expect(
      processor({
        name: SYSTEM_HEALTH_JOB_NAME,
        data: {
          schemaVersion: 1,
          type: SYSTEM_HEALTH_JOB_NAME,
          correlationId,
          createdAt: "2026-12-17T12:00:00.000Z",
          payload: { message: "fixture" },
        },
      }),
    ).resolves.toMatchObject({ status: "ok", correlationId });
    await expect(processor({ name: SYSTEM_HEALTH_JOB_NAME, data: {} })).rejects.toMatchObject({
      name: "UnrecoverableError",
    });
  });
  it("logs failure metadata without copying error messages or payloads", () => {
    createSystemWorker();
    const failed = mocks.worker.on.mock.calls.find(([name]) => name === "failed")?.[1] as (
      job: unknown,
      error: Error,
    ) => void;
    failed(
      { id: "fixture", name: "test", attemptsMade: 1, data: "private payload" },
      new Error("private error"),
    );
    expect(mocks.logger.warn).toHaveBeenCalledWith(
      { jobId: "fixture", jobName: "test", attemptsMade: 1, errorName: "Error" },
      "Job failed",
    );
    failed(undefined, new Error("private error"));
    expect(mocks.logger.warn).toHaveBeenLastCalledWith(
      { jobId: undefined, jobName: undefined, attemptsMade: undefined, errorName: "Error" },
      "Job failed",
    );
  });
  it("disconnects the owned Redis connection after closing", async () => {
    await createSystemWorker().close();
    expect(mocks.worker.close).toHaveBeenCalledTimes(1);
    expect(mocks.connection.disconnect).toHaveBeenCalledTimes(1);
  });
  it("disconnects even if worker close fails", async () => {
    mocks.worker.close.mockRejectedValueOnce(new Error("close failed"));
    await expect(createSystemWorker().close()).rejects.toThrow("close failed");
    expect(mocks.connection.disconnect).toHaveBeenCalledTimes(1);
  });
});
