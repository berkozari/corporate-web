import { describe, expect, it } from "vitest";
import { corporateEditorialBatchSchema } from "../../src/corporate-editorial.js";
const id = "550e8400-e29b-41d4-a716-446655440000";
const expected = { position: 3, isVisible: true, isFeatured: true };
const next = { position: 0, isVisible: false, isFeatured: false };
const item = { id, expected, next };
describe("Corporate editorial batch contract", () => {
  it("preserves explicit zero and false", () =>
    expect(corporateEditorialBatchSchema.parse({ items: [item] })).toEqual({ items: [item] }));
  it("rejects empty and oversized batches", () => {
    for (const items of [[], Array.from({ length: 101 }, () => item)])
      expect(corporateEditorialBatchSchema.safeParse({ items }).success).toBe(false);
  });
  it("rejects duplicate UUIDs regardless of case", () =>
    expect(
      corporateEditorialBatchSchema.safeParse({ items: [item, { ...item, id: id.toUpperCase() }] })
        .success,
    ).toBe(false));
  it("rejects no-op items", () =>
    expect(
      corporateEditorialBatchSchema.safeParse({ items: [{ ...item, next: expected }] }).success,
    ).toBe(false));
  it("requires complete expected and next state", () =>
    expect(
      corporateEditorialBatchSchema.safeParse({ items: [{ ...item, expected: { position: 3 } }] })
        .success,
    ).toBe(false));
  it("rejects unknown content or publication fields", () =>
    expect(
      corporateEditorialBatchSchema.safeParse({
        items: [{ ...item, next: { ...next, title: "not allowed" } }],
      }).success,
    ).toBe(false));
  it("rejects invalid positions and boolean coercion", () => {
    for (const position of [-1, 1.2, 2147483648, "2"])
      expect(
        corporateEditorialBatchSchema.safeParse({
          items: [{ ...item, next: { ...next, position } }],
        }).success,
      ).toBe(false);
    expect(
      corporateEditorialBatchSchema.safeParse({
        items: [{ ...item, next: { ...next, isVisible: "false" } }],
      }).success,
    ).toBe(false);
  });
});
