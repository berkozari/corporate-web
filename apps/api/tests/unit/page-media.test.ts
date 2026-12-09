import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { pageMediaResponseSchema, updatePageMediaSchema } from "@corporate-web/contracts";
import { mergePageMedia, pageMediaKeys } from "../../src/modules/pages/page-media.policy.js";
const a = randomUUID();
const b = randomUUID();
describe("Page media contracts and policy", () => {
  it("accepts one selected image", () =>
    expect(updatePageMediaSchema.parse({ coverMediaId: a })).toEqual({ coverMediaId: a }));
  it("accepts explicit removal", () =>
    expect(updatePageMediaSchema.parse({ ogMediaId: null })).toEqual({ ogMediaId: null }));
  it("allows the same image in both slots", () =>
    expect(updatePageMediaSchema.safeParse({ coverMediaId: a, ogMediaId: a }).success).toBe(true));
  it.each([
    {},
    { coverMediaId: "bad" },
    { ogMediaId: 42 },
    { coverMediaId: a, status: "READY" },
    { ogMediaId: a, ownerKey: "other" },
  ])("rejects invalid patch %j", (value) =>
    expect(updatePageMediaSchema.safeParse(value).success).toBe(false),
  );
  it("preserves an omitted slot", () =>
    expect(mergePageMedia({ coverMediaId: a, ogMediaId: b }, { coverMediaId: null })).toEqual({
      coverMediaId: null,
      ogMediaId: b,
    }));
  it("supports replacing both slots", () =>
    expect(
      mergePageMedia({ coverMediaId: a, ogMediaId: b }, { coverMediaId: b, ogMediaId: a }),
    ).toEqual({ coverMediaId: b, ogMediaId: a }));
  it("uses distinct, stable owner keys", () =>
    expect(pageMediaKeys(a)).toEqual({
      coverMediaId: `page:${a}:cover`,
      ogMediaId: `page:${a}:og`,
    }));
  it("canonicalizes page UUID casing", () =>
    expect(pageMediaKeys(a.toUpperCase())).toEqual(pageMediaKeys(a)));
  it("rejects noncanonical media UUID", () =>
    expect(
      updatePageMediaSchema.safeParse({ coverMediaId: "550E8400-E29B-41D4-A716-446655440000" })
        .success,
    ).toBe(false));
  it("rejects extra response fields", () =>
    expect(
      pageMediaResponseSchema.safeParse({
        success: true,
        data: { coverMediaId: a, ogMediaId: null, storageKey: "private" },
      }).success,
    ).toBe(false));
});
