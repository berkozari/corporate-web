import { describe, expect, it } from "vitest";
import {
  mediaListQuerySchema,
  mediaMetadataRequestSchema,
  mediaPreviewQuerySchema,
  mediaIdParamsSchema,
  mediaAssetSchema,
} from "@corporate-web/contracts";

describe("Media library contracts", () => {
  it("defaults to newest first", () => {
    expect(mediaListQuerySchema.parse({})).toEqual({
      page: 1,
      limit: 20,
      sortBy: "createdAt",
      sortOrder: "desc",
    });
  });
  it("parses URL pagination and trims search", () => {
    expect(mediaListQuerySchema.parse({ page: "2", limit: "5", search: " photo " })).toMatchObject({
      page: 2,
      limit: 5,
      search: "photo",
    });
  });
  it.each([
    { page: "0" },
    { page: "10001" },
    { limit: "101" },
    { limit: "1.5" },
    { status: "DELETED" },
    { status: "DELETING" },
    { kind: "UNKNOWN" },
    { sortBy: "storageKey" },
    { sortOrder: "random" },
    { search: " " },
    { search: "a".repeat(101) },
    { extra: "1" },
    { page: ["1", "2"] },
  ])("rejects invalid query %#", (value) => {
    expect(mediaListQuerySchema.safeParse(value).success).toBe(false);
  });
  it("permits explicit null and empty metadata", () => {
    expect(mediaMetadataRequestSchema.parse({ title: null, altText: " " })).toEqual({
      title: null,
      altText: "",
    });
  });
  it.each([
    {},
    { title: "x".repeat(256) },
    { altText: "x".repeat(501) },
    { status: "READY" },
    { storageKey: "media/staging/x" },
  ])("rejects invalid metadata %#", (value) => {
    expect(mediaMetadataRequestSchema.safeParse(value).success).toBe(false);
  });
  it("defaults preview to thumbnail", () => {
    expect(mediaPreviewQuerySchema.parse({})).toEqual({ variant: "THUMBNAIL" });
  });
  it("does not allow original or arbitrary storage keys", () => {
    expect(mediaPreviewQuerySchema.safeParse({ variant: "ORIGINAL" }).success).toBe(false);
    expect(mediaPreviewQuerySchema.safeParse({ key: "x" }).success).toBe(false);
  });
  it("rejects invalid media UUID", () => {
    expect(mediaIdParamsSchema.safeParse({ id: "bad" }).success).toBe(false);
  });
  it("does not serialize an incomplete asset", () => {
    expect(mediaAssetSchema.safeParse({ id: "bad", storageKey: "secret" }).success).toBe(false);
  });
});
