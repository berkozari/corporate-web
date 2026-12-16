import { type NavigationItemInput, type NavigationMenu } from "@corporate-web/contracts";
export type MenuDraftItem = Omit<
  NavigationItemInput,
  "targetType" | "pageId" | "routeKey" | "externalUrl" | "openInNewTab"
> & {
  targetType: NavigationItemInput["targetType"];
  pageId: string | null;
  routeKey: string | null;
  externalUrl: string | null;
  openInNewTab: boolean;
};
export function toDraft(menu: NavigationMenu): MenuDraftItem[] {
  return [...menu.items]
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
    .map(({ position: _position, ...item }) => ({ ...item }));
}
export function subtreeIds(items: readonly MenuDraftItem[], id: string) {
  const ids = new Set([id]);
  for (let pass = 0; pass < items.length; pass++) {
    for (const item of items) if (item.parentId && ids.has(item.parentId)) ids.add(item.id);
  }
  return ids;
}
export function moveSibling(items: MenuDraftItem[], id: string, delta: -1 | 1) {
  const index = items.findIndex((item) => item.id === id);
  const current = items[index];
  if (!current) return items;
  const siblings = items
    .map((item, i) => ({ item, i }))
    .filter(({ item }) => item.parentId === current.parentId);
  const target = siblings[siblings.findIndex(({ i }) => i === index) + delta];
  if (!target) return items;
  const result = [...items];
  const other = result[target.i];
  if (!other) return items;
  result[index] = other;
  result[target.i] = current;
  return result;
}
export function changeTarget(
  item: MenuDraftItem,
  targetType: MenuDraftItem["targetType"],
): MenuDraftItem {
  return {
    ...item,
    targetType,
    pageId: targetType === "PAGE" ? "" : null,
    routeKey: targetType === "ROUTE" ? "home" : null,
    externalUrl: targetType === "EXTERNAL" ? "" : null,
    openInNewTab: false,
  };
}
