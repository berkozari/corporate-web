import { describe, expect, it, vi } from "vitest";
import {
  boundedProbe,
  createSnapshotCache,
} from "../../src/modules/monitoring/monitoring.service.js";
import { createMonitoringLimiter } from "../../src/routes/monitoring.routes.js";
import type { MonitoringSnapshot } from "@corporate-web/contracts";
const snapshot: MonitoringSnapshot = {
  sampledAt: "2026-12-17T00:00:00.000Z",
  api: {
    uptimeSeconds: 1,
    rssBytes: 1,
    heapUsedBytes: 1,
    responses: 0,
    clientErrors: 0,
    serverErrors: 0,
  },
  database: false,
  redis: false,
  queues: ["system", "media", "publication", "email"].map((name) => ({
    name: name as "system" | "media" | "publication" | "email",
    counts: null,
    workers: null,
  })),
  retainedFailures: null,
};
describe("monitoring bounds", () => {
  it("returns fallback on rejected probes", async () => {
    expect(
      await boundedProbe(async () => {
        throw new Error("secret");
      }, null)(),
    ).toBeNull();
  });
  it("times out without starting another unresolved probe", async () => {
    let finish: (value: number) => void = () => undefined;
    const load = vi.fn(
      () =>
        new Promise<number>((resolve) => {
          finish = resolve;
        }),
    );
    const probe = boundedProbe<number | null>(load, null, 5);
    expect(await probe()).toBeNull();
    expect(await probe()).toBeNull();
    expect(load).toHaveBeenCalledOnce();
    finish(7);
    await Promise.resolve();
  });
  it("coalesces concurrent snapshots and caches briefly", async () => {
    let now = 0;
    const load = vi.fn(async () => snapshot);
    const get = createSnapshotCache(load, 10, () => now);
    await Promise.all([get(), get()]);
    expect(load).toHaveBeenCalledOnce();
    await get();
    expect(load).toHaveBeenCalledOnce();
    now = 11;
    await get();
    expect(load).toHaveBeenCalledTimes(2);
  });
  it("limits requests without Redis and resets the window", () => {
    let now = 0;
    const limit = createMonitoringLimiter(() => now);
    for (let i = 0; i < 120; i++) expect(limit()).toBe(0);
    expect(limit()).toBe(60);
    now = 60_000;
    expect(limit()).toBe(0);
  });
});
