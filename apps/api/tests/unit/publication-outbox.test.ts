import { describe, expect, it } from "vitest";
import {
  outboxAvailableAt,
  outboxRetryDelay,
} from "../../src/modules/publishing/publication-outbox-policy.js";
const now = new Date("2026-12-15T00:00:00Z");
describe("Publication outbox policy", () => {
  it("makes overdue schedules immediately eligible", () =>
    expect(outboxAvailableAt(new Date(now.getTime() - 1000), now)).toEqual(now));
  it("makes schedules inside the horizon immediately eligible", () =>
    expect(outboxAvailableAt(new Date(now.getTime() + 3600000), now)).toEqual(now));
  it("defers far future schedules to the 24-hour horizon", () =>
    expect(outboxAvailableAt(new Date(now.getTime() + 172800000), now).getTime()).toBe(
      now.getTime() + 86400000,
    ));
  it("uses bounded exponential retry", () =>
    expect([1, 2, 3, 20].map(outboxRetryDelay)).toEqual([5000, 10000, 20000, 300000]));
});
