import { describe, expect, it, vi } from "vitest";

import { createDependencyProbe } from "../../src/health/dependency-probe.js";

describe("dependency probe", () => {
  it("returns true for a healthy dependency", async () => {
    const probe = createDependencyProbe(async () => true);

    expect(await probe()).toBe(true);
  });

  it("returns false for an unhealthy dependency", async () => {
    const probe = createDependencyProbe(async () => false);

    expect(await probe()).toBe(false);
  });

  it("handles dependency exceptions safely", async () => {
    const probe = createDependencyProbe(async () => {
      throw new Error("Sensitive connection error");
    });

    expect(await probe()).toBe(false);
  });

  it("shares concurrent dependency checks", async () => {
    const check = vi.fn(async () => true);
    const probe = createDependencyProbe(check);

    const results = await Promise.all([probe(), probe(), probe()]);

    expect(results).toEqual([true, true, true]);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("checks the dependency again after completion", async () => {
    const check = vi.fn(async () => true);
    const probe = createDependencyProbe(check);

    await probe();
    await probe();

    expect(check).toHaveBeenCalledTimes(2);
  });

  it("enforces timeout without starting duplicate checks", async () => {
    vi.useFakeTimers();

    try {
      let finish: (value: boolean) => void = () => {
        throw new Error("Probe not initialized");
      };

      const check = vi.fn(
        () =>
          new Promise<boolean>((resolve) => {
            finish = resolve;
          }),
      );

      const probe = createDependencyProbe(check, 100);

      const first = probe();

      await vi.advanceTimersByTimeAsync(100);

      expect(await first).toBe(false);

      const second = probe();

      await vi.advanceTimersByTimeAsync(100);

      expect(await second).toBe(false);
      expect(check).toHaveBeenCalledTimes(1);

      finish(true);

      await vi.advanceTimersByTimeAsync(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
