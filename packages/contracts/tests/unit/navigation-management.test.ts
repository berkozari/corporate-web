import { describe, expect, it } from "vitest";
import {
  createNavigationMenuSchema,
  replaceNavigationMenuSchema,
  navigationSiblingPositions,
} from "../../src/navigation-management.js";
const ids = [
  "550e8400-e29b-41d4-a716-446655440000",
  "550e8400-e29b-41d4-a716-446655440001",
  "550e8400-e29b-41d4-a716-446655440002",
  "550e8400-e29b-41d4-a716-446655440003",
] as const;
const group = (id: string, parentId: string | null = null) => ({
  id,
  parentId,
  label: "Group",
  labelTr: "Grup",
  isEnabled: true,
  targetType: "GROUP",
  pageId: null,
  routeKey: null,
  externalUrl: null,
  openInNewTab: false,
});
const payload = (items: unknown[]) => ({ version: 0, name: "Header", isEnabled: true, items });
const valid = (items: unknown[]) => replaceNavigationMenuSchema.safeParse(payload(items)).success;
describe("Navigation contracts", () => {
  it("validates menu creation and rejects unknown fields", () => {
    expect(
      createNavigationMenuSchema.safeParse({ location: "HEADER", name: "Header" }).success,
    ).toBe(true);
    expect(
      createNavigationMenuSchema.safeParse({ location: "HEADER", name: "Header", isEnabled: true })
        .success,
    ).toBe(false);
  });
  it("accepts a three-level tree regardless of array order", () => {
    expect(valid([group(ids[2], ids[1]), group(ids[0]), group(ids[1], ids[0])])).toBe(true);
  });
  it("rejects duplicate IDs including case variants", () => {
    expect(valid([group(ids[0]), group(ids[0].toUpperCase())])).toBe(false);
  });
  it("rejects an unknown parent", () => {
    expect(valid([group(ids[0], ids[1])])).toBe(false);
  });
  it("rejects self-parent", () => {
    expect(valid([group(ids[0], ids[0])])).toBe(false);
  });
  it("rejects a multi-item cycle", () => {
    expect(valid([group(ids[0], ids[1]), group(ids[1], ids[0])])).toBe(false);
  });
  it("rejects four levels", () => {
    expect(
      valid([group(ids[0]), group(ids[1], ids[0]), group(ids[2], ids[1]), group(ids[3], ids[2])]),
    ).toBe(false);
  });
  it("rejects over 100 items", () => {
    expect(
      valid(
        Array.from({ length: 101 }, (_, i) =>
          group(`550e8400-e29b-41d4-a716-${String(i).padStart(12, "0")}`),
        ),
      ),
    ).toBe(false);
  });
  it("allows page and known application targets", () => {
    expect(
      valid([
        { ...group(ids[0]), targetType: "PAGE", pageId: ids[1] },
        { ...group(ids[1]), targetType: "ROUTE", routeKey: "careers" },
      ]),
    ).toBe(true);
  });
  it("rejects an unregistered route", () => {
    expect(valid([{ ...group(ids[0]), targetType: "ROUTE", routeKey: "admin" }])).toBe(false);
  });
  it("rejects mixed target fields and non-external new tabs", () => {
    expect(valid([{ ...group(ids[0]), pageId: ids[1] }])).toBe(false);
    expect(valid([{ ...group(ids[0]), openInNewTab: true }])).toBe(false);
  });
  it("accepts a valid external URL", () => {
    expect(
      valid([
        {
          ...group(ids[0]),
          targetType: "EXTERNAL",
          externalUrl: "https://example.com/path?q=1",
          openInNewTab: true,
        },
      ]),
    ).toBe(true);
  });
  it.each([
    "javascript:alert(1)",
    "//example.com",
    "https://user:pass@example.com",
    "https://example.com\\evil",
    "https://",
    "https://example.com/a b",
  ])("rejects unsafe URL %s", (externalUrl) => {
    expect(valid([{ ...group(ids[0]), targetType: "EXTERNAL", externalUrl }])).toBe(false);
  });
  it("rejects client-supplied positions", () => {
    expect(valid([{ ...group(ids[0]), position: 9 }])).toBe(false);
  });
  it("rejects negative and fractional versions", () => {
    for (const version of [-1, 1.5])
      expect(replaceNavigationMenuSchema.safeParse({ ...payload([]), version }).success).toBe(
        false,
      );
  });
  it("assigns contiguous positions per sibling group", () => {
    const parsed = replaceNavigationMenuSchema.parse(
      payload([group(ids[0]), group(ids[1], ids[0]), group(ids[2]), group(ids[3], ids[0])]),
    );
    expect(navigationSiblingPositions(parsed.items).map(({ position }) => position)).toEqual([
      0, 0, 1, 1,
    ]);
  });
});
