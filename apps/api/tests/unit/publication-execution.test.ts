import { describe, expect, it } from "vitest";
import { AppError } from "../../src/utils/app-error.js";
import {
  classifyPublicationFailure,
  shouldBlockExecution,
} from "../../src/modules/publishing/publication-execution-policy.js";

describe("Publication execution policy", () => {
  it("classifies source conflicts as permanent", () =>
    expect(
      classifyPublicationFailure(new AppError("private", 409, "REVISION_SOURCE_CONFLICT")),
    ).toEqual({ kind: "PERMANENT", code: "REVISION_SOURCE_CONFLICT" }));
  it("classifies revoked scheduler as permanent", () =>
    expect(
      classifyPublicationFailure(new AppError("private", 409, "REVISION_SCHEDULER_UNAVAILABLE")),
    ).toEqual({ kind: "PERMANENT", code: "REVISION_SCHEDULER_UNAVAILABLE" }));
  it("classifies media conflicts as permanent", () =>
    expect(
      classifyPublicationFailure(new AppError("private", 409, "MEDIA_STATE_CONFLICT")),
    ).toEqual({ kind: "PERMANENT", code: "MEDIA_STATE_CONFLICT" }));
  it("sanitizes unknown exceptions", () =>
    expect(classifyPublicationFailure(new Error("private database data"))).toEqual({
      kind: "TRANSIENT",
      code: "EXECUTION_FAILED",
    }));
  it("does not retry permanent failures", () =>
    expect(shouldBlockExecution({ kind: "PERMANENT", code: "REVISION_CONFLICT" }, 1)).toBe(true));
  it("blocks transient failures on the third attempt", () =>
    expect(
      [1, 2, 3].map((n) =>
        shouldBlockExecution({ kind: "TRANSIENT", code: "EXECUTION_FAILED" }, n),
      ),
    ).toEqual([false, false, true]));
});
