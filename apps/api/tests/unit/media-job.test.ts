import { describe, expect, it } from "vitest";
import {
  mediaJobSchema,
  mediaJobId,
  retryDelayMs,
  redisConnection,
} from "../../src/modules/media/media-job.js";
const assetId = "550e8400-e29b-41d4-a716-446655440000";
describe("media job contract", () => {
  it("creates generation-specific IDs", () => {
    expect(mediaJobId({ assetId, generation: 0 })).toBe(`media-${assetId}-0`);
    expect(mediaJobId({ assetId, generation: 1 })).not.toBe(mediaJobId({ assetId, generation: 0 }));
  });
  it.each([-1, 3, 0.5, "1"])("rejects generation %s", (generation) => {
    expect(mediaJobSchema.safeParse({ assetId, generation }).success).toBe(false);
  });
  it("rejects non-v4 IDs", () => {
    expect(
      mediaJobSchema.safeParse({ assetId: "550e8400-e29b-11d4-a716-446655440000", generation: 0 })
        .success,
    ).toBe(false);
  });
  it("rejects extra properties", () => {
    expect(
      mediaJobSchema.safeParse({ assetId, generation: 0, storageKey: "private" }).success,
    ).toBe(false);
  });
  it("bounds retry delays", () => {
    expect(retryDelayMs(1)).toBe(5000);
    expect(retryDelayMs(2)).toBe(10000);
    expect(() => retryDelayMs(3)).toThrow();
  });
  it("uses bounded producer retries", () => {
    expect(redisConnection("redis://127.0.0.1:6382/0", false)).toMatchObject({
      port: 6382,
      db: 0,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
  });
  it("supports worker blocking connections", () => {
    expect(redisConnection("redis://localhost", true)).toMatchObject({
      port: 6379,
      maxRetriesPerRequest: null,
    });
  });
  it("supports TLS and database selection", () => {
    expect(redisConnection("rediss://user:p%40ss@localhost:6380/2", true)).toMatchObject({
      username: "user",
      password: "p@ss",
      tls: {},
      db: 2,
    });
  });
  it.each(["http://localhost", "redis://localhost/abc", "redis://localhost?bad=true"])(
    "rejects unsupported connection %s",
    (url) => {
      expect(() => redisConnection(url, false)).toThrow();
    },
  );
});
