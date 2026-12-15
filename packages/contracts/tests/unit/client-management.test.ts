import { describe, expect, it } from "vitest";
import { createClientSchema, clientTranslationInputSchema } from "../../src/corporate-content.js";
import {
  updateClientSchema,
  clientListQuerySchema,
  clientTranslationParamsSchema,
  clientMediaSchema,
} from "../../src/client-management.js";
const id = "b0e96bde-a6c6-4a84-9744-62bb16419669";
describe("client management contracts", () => {
  it("preserves omitted fields", () =>
    expect(updateClientSchema.parse({ name: "Updated" })).toEqual({ name: "Updated" }));
  it("preserves false and zero", () =>
    expect(updateClientSchema.parse({ position: 0, isVisible: false })).toEqual({
      position: 0,
      isVisible: false,
    }));
  it("rejects empty and unknown PATCH fields", () => {
    expect(updateClientSchema.safeParse({}).success).toBe(false);
    expect(updateClientSchema.safeParse({ status: "PUBLISHED" }).success).toBe(false);
  });
  it("defaults list query", () =>
    expect(clientListQuerySchema.parse({})).toEqual({
      page: 1,
      limit: 20,
      sortBy: "position",
      sortOrder: "asc",
    }));
  it("parses false filters", () =>
    expect(clientListQuerySchema.parse({ page: "2", isVisible: "false" })).toMatchObject({
      page: 2,
      isVisible: false,
    }));
  it("rejects invalid queries", () => {
    for (const q of [
      { limit: "101" },
      { page: "0" },
      { sortBy: "description" },
      { isFeatured: "yes" },
      { search: "\0" },
    ])
      expect(clientListQuerySchema.safeParse(q).success).toBe(false);
  });
  it("accepts Turkish translation route only", () => {
    expect(clientTranslationParamsSchema.safeParse({ id, locale: "tr" }).success).toBe(true);
    expect(clientTranslationParamsSchema.safeParse({ id, locale: "en" }).success).toBe(false);
  });
  it("requires valid create fields", () => {
    expect(createClientSchema.safeParse({ name: "Acme" }).success).toBe(true);
    expect(createClientSchema.safeParse({ name: " " }).success).toBe(false);
  });
  it("validates translation fields", () => {
    expect(clientTranslationInputSchema.safeParse({ locale: "tr", name: "Acme TR" }).success).toBe(
      true,
    );
    expect(
      clientTranslationInputSchema.safeParse({
        ...{ locale: "tr", name: "Acme TR" },
        isVisible: true,
      }).success,
    ).toBe(false);
  });
  it("accepts UUID v4 or null logo", () => {
    expect(clientMediaSchema.safeParse({ logoMediaId: id }).success).toBe(true);
    expect(clientMediaSchema.safeParse({ logoMediaId: null }).success).toBe(true);
    expect(clientMediaSchema.safeParse({}).success).toBe(false);
  });
});
