import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ construct: vi.fn(), on: vi.fn(), error: vi.fn() }));
vi.mock("ioredis", () => ({
  Redis: class {
    constructor(options: unknown) {
      mocks.construct(options);
      return { on: mocks.on };
    }
  },
}));
vi.mock("../../src/config/env.js", () => ({
  env: { REDIS_HOST: "127.0.0.1", REDIS_PORT: 6382, REDIS_DB: 15, REDIS_PASSWORD: "fixture" },
}));
vi.mock("../../src/lib/logger.js", () => ({ logger: { error: mocks.error } }));
import {
  createWorkerConnection,
  createProducerConnection,
  createQueueEventsConnection,
} from "../../src/config/redis.js";
beforeEach(() => vi.clearAllMocks());
it("uses unlimited retries for blocking worker and event connections", () => {
  createWorkerConnection();
  createQueueEventsConnection();
  expect(mocks.construct).toHaveBeenCalledTimes(2);
  expect(mocks.construct).toHaveBeenCalledWith({
    host: "127.0.0.1",
    port: 6382,
    db: 15,
    password: "fixture",
    connectTimeout: 5000,
    maxRetriesPerRequest: null,
  });
  expect(mocks.on).toHaveBeenCalledTimes(2);
});
it("uses a bounded producer and logs only safe connection metadata", () => {
  createProducerConnection();
  expect(mocks.construct).toHaveBeenCalledWith(
    expect.objectContaining({ maxRetriesPerRequest: 1, enableOfflineQueue: false }),
  );
  const callback = mocks.on.mock.calls[0]?.[1] as (error: Error) => void;
  callback(new Error("private fixture"));
  expect(mocks.error).toHaveBeenCalledWith(
    { connection: "producer", errorName: "Error" },
    "Redis connection error",
  );
});
