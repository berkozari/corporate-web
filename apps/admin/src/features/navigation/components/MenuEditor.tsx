import { useRef, useState, type ReactNode } from "react";
import {
  navigationRouteKeySchema,
  replaceNavigationMenuSchema,
  type NavigationMenu,
} from "@corporate-web/contracts";
import { Button } from "@/components/ui/button";
import { saveMenu } from "../services/navigation.api";
import {
  changeTarget,
  moveSibling,
  subtreeIds,
  toDraft,
  type MenuDraftItem,
} from "../utils/menu-tree";
import { activeScope } from "@/features/corporate-content/utils/content-editor";
export function MenuEditor({
  menu,
  scope,
  onClose,
}: {
  menu: NavigationMenu;
  scope: string;
  onClose: () => void;
}) {
  const [name, setName] = useState(menu.name);
  const [enabled, setEnabled] = useState(menu.isEnabled);
  const [items, setItems] = useState(() => toDraft(menu));
  const [message, setMessage] = useState("");
  const [blocked, setBlocked] = useState(false);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const update = (id: string, patch: Partial<MenuDraftItem>) =>
    setItems((old) => old.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  const add = () =>
    setItems((old) =>
      old.length >= 100
        ? old
        : [
            ...old,
            {
              id: crypto.randomUUID(),
              parentId: null,
              label: "",
              labelTr: null,
              isEnabled: true,
              targetType: "GROUP",
              pageId: null,
              routeKey: null,
              externalUrl: null,
              openInNewTab: false,
            },
          ],
    );
  async function submit() {
    if (inFlight.current || blocked || !activeScope(scope)) return;
    const result = replaceNavigationMenuSchema.safeParse({
      version: menu.version,
      name,
      isEnabled: enabled,
      items: items.map((item) => ({ ...item, labelTr: item.labelTr?.trim() || null })),
    });
    if (!result.success) {
      setMessage("Invalid menu: check labels, targets, hierarchy and maximum depth (3).");
      return;
    }
    inFlight.current = true;
    setSaving(true);
    setMessage("");
    try {
      await saveMenu(menu.id, result.data);
      if (activeScope(scope)) onClose();
    } catch {
      if (activeScope(scope)) {
        setMessage("Save could not be confirmed. Reload before another change.");
        setBlocked(true);
      }
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }
  function renderTree(parentId: string | null, depth: number): ReactNode {
    if (depth > 3) return null;
    return items
      .filter((item) => item.parentId === parentId)
      .map((item) => (
        <div
          key={item.id}
          className="space-y-2 rounded border p-3"
          style={{ marginLeft: depth === 1 ? 0 : 16 }}
        >
          <p className="font-medium">
            {item.label || "New item"} · {item.targetType}
          </p>
          <label className="block">
            English label{" "}
            <input
              className="rounded border p-1"
              maxLength={160}
              value={item.label}
              onChange={(e) => update(item.id, { label: e.target.value })}
            />
          </label>
          <label className="block">
            Turkish label{" "}
            <input
              className="rounded border p-1"
              maxLength={160}
              value={item.labelTr ?? ""}
              onChange={(e) => update(item.id, { labelTr: e.target.value })}
            />
          </label>
          <label className="block">
            Target{" "}
            <select
              value={item.targetType}
              onChange={(e) => {
                const target = e.target.value as MenuDraftItem["targetType"];
                setItems((old) =>
                  old.map((node) => (node.id === item.id ? changeTarget(node, target) : node)),
                );
              }}
            >
              {["GROUP", "PAGE", "ROUTE", "EXTERNAL"].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          {item.targetType === "PAGE" && (
            <label className="block">
              CMS page UUID{" "}
              <input
                className="rounded border p-1"
                value={item.pageId ?? ""}
                onChange={(e) => update(item.id, { pageId: e.target.value })}
              />
            </label>
          )}
          {item.targetType === "ROUTE" && (
            <label className="block">
              Route{" "}
              <select
                value={item.routeKey ?? "home"}
                onChange={(e) => update(item.id, { routeKey: e.target.value })}
              >
                {navigationRouteKeySchema.options.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
          )}
          {item.targetType === "EXTERNAL" && (
            <>
              <label className="block">
                External URL{" "}
                <input
                  className="rounded border p-1"
                  value={item.externalUrl ?? ""}
                  onChange={(e) => update(item.id, { externalUrl: e.target.value })}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={item.openInNewTab}
                  onChange={(e) => update(item.id, { openInNewTab: e.target.checked })}
                />{" "}
                Open in new tab
              </label>
            </>
          )}
          <label className="block">
            Parent{" "}
            <select
              value={item.parentId ?? ""}
              onChange={(e) => {
                const next = e.target.value || null;
                const candidate = items.map((node) =>
                  node.id === item.id ? { ...node, parentId: next } : node,
                );
                let maxDepth = 0;
                const map = new Map(candidate.map((node) => [node.id, node]));
                for (const node of candidate) {
                  let p = node.parentId,
                    d = 1;
                  while (p !== null && d <= 3) {
                    d++;
                    p = map.get(p)?.parentId ?? null;
                  }
                  maxDepth = Math.max(maxDepth, d);
                }
                if (maxDepth > 3) {
                  setMessage("Maximum menu depth is 3.");
                  return;
                }
                setMessage("");
                setItems(candidate);
              }}
            >
              <option value="">Root</option>
              {items
                .filter((node) => !subtreeIds(items, item.id).has(node.id))
                .map((node) => (
                  <option key={node.id} value={node.id}>
                    {node.label || node.id}
                  </option>
                ))}
            </select>
          </label>
          <label className="block">
            <input
              type="checkbox"
              checked={item.isEnabled}
              onChange={(e) => update(item.id, { isEnabled: e.target.checked })}
            />{" "}
            Item enabled
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setItems((old) => moveSibling(old, item.id, -1))}
            >
              Move up
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setItems((old) => moveSibling(old, item.id, 1))}
            >
              Move down
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (window.confirm("Remove item and descendants?"))
                  setItems((old) => {
                    const removed = subtreeIds(old, item.id);
                    return old.filter((node) => !removed.has(node.id));
                  });
              }}
            >
              Remove subtree
            </Button>
          </div>
          {renderTree(item.id, depth + 1)}
        </div>
      ));
  }
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold">{menu.location} menu</h2>
      <p>Version {menu.version}</p>
      <Button variant="outline" disabled={saving} onClick={onClose}>
        {blocked ? "Reload menus" : "Back (discard changes)"}
      </Button>
      {message && <p role="alert">{message}</p>}
      <fieldset disabled={saving || blocked} className="space-y-3">
        <label className="block">
          Menu name{" "}
          <input
            className="rounded border p-1"
            value={name}
            maxLength={120}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="block">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />{" "}
          Menu enabled
        </label>
        {renderTree(null, 1)}
        <Button type="button" variant="outline" disabled={items.length >= 100} onClick={add}>
          Add item
        </Button>
        <Button type="button" onClick={() => void submit()}>
          Save changes
        </Button>
      </fieldset>
    </section>
  );
}
