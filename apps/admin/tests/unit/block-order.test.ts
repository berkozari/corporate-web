import { describe, expect, it } from "vitest";
import { planBlockMove, sameBlockOrder } from "@/features/pages/utils/block-order";

describe("Block order planning", () => {
  it("moves down without mutating the original snapshot", () => {
    const ids = Object.freeze(["a", "b", "c"]);
    expect(planBlockMove(ids, "a", "c")).toEqual({
      expectedBlockIds: ["a", "b", "c"],
      blockIds: ["b", "c", "a"],
    });
    expect(ids).toEqual(["a", "b", "c"]);
  });
  it("moves up", () => {
    expect(planBlockMove(["a", "b", "c"], "c", "a")?.blockIds).toEqual(["c", "a", "b"]);
  });
  it("ignores same-position drops", () => {
    expect(planBlockMove(["a", "b"], "a", "a")).toBeNull();
  });
  it("rejects missing source or target", () => {
    expect(planBlockMove(["a", "b"], "x", "b")).toBeNull();
    expect(planBlockMove(["a", "b"], "a", "x")).toBeNull();
  });
  it("rejects duplicate IDs and oversized lists", () => {
    expect(planBlockMove(["a", "a", "b"], "a", "b")).toBeNull();
    expect(
      planBlockMove(
        Array.from({ length: 101 }, (_, i) => String(i)),
        "0",
        "100",
      ),
    ).toBeNull();
  });
  it("supports all 100 blocks and compares ordered snapshots", () => {
    const ids = Array.from({ length: 100 }, (_, i) => String(i));
    const result = planBlockMove(ids, "99", "0");
    expect(result?.blockIds).toEqual(["99", ...ids.slice(0, 99)]);
    expect(sameBlockOrder(ids, [...ids])).toBe(true);
    expect(sameBlockOrder(ids, ids.slice(1))).toBe(false);
    expect(sameBlockOrder(ids, [...ids].reverse())).toBe(false);
  });
});
