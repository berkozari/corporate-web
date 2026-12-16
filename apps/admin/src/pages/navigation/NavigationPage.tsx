import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { navigationLocationSchema, type NavigationMenu } from "@corporate-web/contracts";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import { activeScope } from "@/features/corporate-content/utils/content-editor";
import { Button } from "@/components/ui/button";
import { MenuEditor } from "@/features/navigation/components/MenuEditor";
import { createMenu, listMenus } from "@/features/navigation/services/navigation.api";
function NavigationWorkspace({ scope }: { scope: string }) {
  const [selected, setSelected] = useState<NavigationMenu | null>(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [blocked, setBlocked] = useState(false);
  const pending = useRef(false);
  const list = useQuery({
    queryKey: ["session", scope, "navigation", revision],
    queryFn: ({ signal }) => listMenus(signal),
    enabled: !selected,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const reload = () => {
    setSelected(null);
    setMessage("");
    setBlocked(false);
    setRevision((old) => old + 1);
  };
  async function create(location: NavigationMenu["location"]) {
    if (pending.current || blocked || !activeScope(scope)) return;
    pending.current = true;
    setBusy(true);
    setMessage("");
    try {
      const menu = await createMenu({ location, name: location });
      if (activeScope(scope)) setSelected(menu);
    } catch {
      if (activeScope(scope)) {
        setMessage("Create could not be confirmed. Reload menus before retrying.");
        setBlocked(true);
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  if (selected)
    return (
      <MenuEditor
        key={`${selected.id}:${selected.version}`}
        menu={selected}
        scope={scope}
        onClose={reload}
      />
    );
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Navigation Management</h1>
      {message && <p role="alert">{message}</p>}
      {blocked && <Button onClick={reload}>Reload menus</Button>}
      {list.isPending ? (
        <p role="status">Loading…</p>
      ) : list.isError ? (
        <p role="alert">
          Menus unavailable. <Button onClick={() => void list.refetch()}>Retry</Button>
        </p>
      ) : (
        navigationLocationSchema.options.map((location) => {
          const menu = list.data.find((row) => row.location === location);
          return (
            <div key={location} className="flex items-center justify-between rounded border p-4">
              <div>
                <h2>{location}</h2>
                <p>
                  {menu
                    ? `${menu.name} · ${menu.isEnabled ? "Enabled" : "Disabled"} · ${menu.items.length} items`
                    : "Not configured"}
                </p>
              </div>
              <Button
                disabled={busy || blocked}
                onClick={() => (menu ? setSelected(menu) : void create(location))}
              >
                {menu ? "Open" : "Create"}
              </Button>
            </div>
          );
        })
      )}
    </section>
  );
}
export function NavigationPage() {
  const scope = useAuthStore((state) => state.session?.scopeId);
  const role = useAuthStore((state) => state.session?.user.role);
  return scope && role === "ADMIN" ? <NavigationWorkspace key={scope} scope={scope} /> : null;
}
