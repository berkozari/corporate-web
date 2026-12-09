import { describe, expect, it } from "vitest";
import {
  summarizeLocaleReadiness,
  type BlockReadiness,
  type ReadinessState,
} from "@corporate-web/contracts";

const block: BlockReadiness = {
  blockId: "550e8400-e29b-41d4-a716-446655440000",
  type: "HERO",
  position: 0,
  state: "READY",
};

describe("localized publication completeness", () => {
  it("allows a complete page without enabled blocks", () => {
    expect(summarizeLocaleReadiness("READY", [])).toEqual({
      page: "READY",
      ready: true,
      total: 1,
      completed: 1,
      blocks: [],
    });
  });

  it("requires the page translation even without blocks", () => {
    const result = summarizeLocaleReadiness("MISSING", []);

    expect(result.ready).toBe(false);
    expect(result.completed).toBe(0);
    expect(result.total).toBe(1);
  });

  it("counts page content and enabled blocks", () => {
    const result = summarizeLocaleReadiness("READY", [
      block,
      {
        ...block,
        blockId: "550e8400-e29b-41d4-a716-446655440001",
        position: 1,
        state: "MISSING",
      },
    ]);

    expect(result.total).toBe(3);
    expect(result.completed).toBe(2);
    expect(result.ready).toBe(false);
  });

  it.each<ReadinessState>(["MISSING", "INVALID", "INCOMPLETE", "MEDIA_INVALID"])(
    "rejects block state %s",
    (state) => {
      const result = summarizeLocaleReadiness("READY", [{ ...block, state }]);

      expect(result.ready).toBe(false);
    },
  );

  it("allows complete page and block content", () => {
    const result = summarizeLocaleReadiness("READY", [block]);

    expect(result.ready).toBe(true);
    expect(result.completed).toBe(result.total);
  });

  it("rejects the block limit even if all inspected items are ready", () => {
    const result = summarizeLocaleReadiness("READY", [block], true);

    expect(result.ready).toBe(false);
  });
});
