import { describe, expect, it } from "vitest";
import { corporateImportSchema } from "../../src/corporate-publication.js";
const id = "550e8400-e29b-41d4-a716-446655440000";
const valid = {
  revisionId: id,
  expectedVersion: 0,
  kind: "services",
  ids: [id],
  featuredOnly: false,
};
describe("corporate import contract", () => {
  it("accepts zero version and explicit false", () =>
    expect(corporateImportSchema.parse(valid)).toEqual(valid));
  it("rejects case-insensitive duplicates", () =>
    expect(corporateImportSchema.safeParse({ ...valid, ids: [id, id.toUpperCase()] }).success).toBe(
      false,
    ));
  it("rejects empty and oversized selections", () => {
    for (const ids of [
      [],
      Array.from(
        { length: 11 },
        (_, i) => `550e8400-e29b-41d4-a716-4466554400${String(i).padStart(2, "0")}`,
      ),
    ])
      expect(corporateImportSchema.safeParse({ ...valid, ids }).success).toBe(false);
  });
  it("rejects unknown kinds and injected snapshot fields", () => {
    expect(corporateImportSchema.safeParse({ ...valid, kind: "pages" }).success).toBe(false);
    expect(corporateImportSchema.safeParse({ ...valid, snapshot: {} }).success).toBe(false);
  });
});
