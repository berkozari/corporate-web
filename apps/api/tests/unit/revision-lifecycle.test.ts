import { describe, expect, it } from "vitest";
import {
  revisionArchiveSchema,
  revisionHistoryQuerySchema,
  revisionRestoreSchema,
  revisionUnpublishSchema,
} from "@corporate-web/contracts";
const id = "550e8400-e29b-41d4-a716-446655440000";
const input = { revisionId: id, expectedVersion: 0, note: "Reason" };
describe("Revision lifecycle contracts", () => {
  it("requires a reason and current revision version to archive", () => {
    expect(revisionArchiveSchema.safeParse(input).success).toBe(true);
    expect(revisionArchiveSchema.safeParse({ ...input, note: "  " }).success).toBe(false);
    expect(revisionArchiveSchema.safeParse({ ...input, expectedVersion: -1 }).success).toBe(false);
  });
  it("rejects client-supplied states and snapshots on restore", () => {
    expect(revisionRestoreSchema.safeParse({ sourceRevisionId: id, note: "Restore" }).success).toBe(
      true,
    );
    expect(
      revisionRestoreSchema.safeParse({ sourceRevisionId: id, note: "Restore", state: "PUBLISHED" })
        .success,
    ).toBe(false);
  });
  it("requires an explicit version and note to unpublish", () => {
    expect(revisionUnpublishSchema.safeParse(input).success).toBe(true);
    expect(revisionUnpublishSchema.safeParse({ revisionId: id, note: "Reason" }).success).toBe(
      false,
    );
    expect(revisionUnpublishSchema.safeParse({ ...input, note: "x".repeat(401) }).success).toBe(
      false,
    );
  });
  it("bounds and parses history pagination", () => {
    expect(revisionHistoryQuerySchema.parse({})).toEqual({ limit: 20 });
    expect(revisionHistoryQuerySchema.parse({ beforeNumber: "3", limit: "2" })).toEqual({
      beforeNumber: 3,
      limit: 2,
    });
    for (const invalid of [
      { limit: "51" },
      { beforeNumber: "0" },
      { limit: ["1", "2"] },
      { limit: ["1"] },
      { limit: true },
      { unknown: "1" },
    ])
      expect(revisionHistoryQuerySchema.safeParse(invalid).success).toBe(false);
  });
});
