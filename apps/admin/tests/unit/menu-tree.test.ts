import { describe, expect, it } from "vitest";
import {
  changeTarget,
  moveSibling,
  subtreeIds,
  type MenuDraftItem,
} from "@/features/navigation/utils/menu-tree";
const item = (id: string, parentId: string | null = null): MenuDraftItem => ({
  id,
  parentId,
  label: id,
  labelTr: null,
  targetType: "GROUP",
  pageId: null,
  routeKey: null,
  externalUrl: null,
  openInNewTab: false,
  isEnabled: true,
});
describe("Menu tree editor", () => {
  it("collects descendants only", () =>
    expect([...subtreeIds([item("a"), item("b", "a"), item("c", "b"), item("d")], "a")]).toEqual([
      "a",
      "b",
      "c",
    ]));
  it("moves only siblings", () =>
    expect(
      moveSibling([item("a"), item("b", "a"), item("c")], "c", -1).map((node) => node.id),
    ).toEqual(["c", "b", "a"]));
  it("does not move past sibling boundary", () =>
    expect(moveSibling([item("a"), item("b", "a")], "b", -1).map((node) => node.id)).toEqual([
      "a",
      "b",
    ]));
  it("clears obsolete target fields", () =>
    expect(
      changeTarget(
        {
          ...item("a"),
          targetType: "EXTERNAL",
          externalUrl: "https://example.com",
          openInNewTab: true,
        },
        "ROUTE",
      ),
    ).toMatchObject({
      targetType: "ROUTE",
      routeKey: "home",
      externalUrl: null,
      openInNewTab: false,
      pageId: null,
    }));
});
