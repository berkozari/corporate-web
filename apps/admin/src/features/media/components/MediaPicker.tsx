import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { type MediaAssetData, type MediaListQuery } from "@corporate-web/contracts";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import { authStore } from "@/stores/auth.store";
import { getMedia, getPreview, listMedia, mediaKeys } from "../services/media.api";

import { MAX_MEDIA_SELECTION, toggleMediaSelection } from "../utils/media-selection";

type Props = { multiple?: boolean; onSelect: (ids: string[]) => void; onClose: () => void };
function Thumbnail({ asset, scope }: { asset: MediaAssetData; scope: string }) {
  const query = useQuery({
    queryKey: mediaKeys.preview(scope, asset.id, "THUMBNAIL"),
    queryFn: ({ signal }) => getPreview(asset.id, "THUMBNAIL", signal),
    enabled: asset.variants.some((v) => v.kind === "THUMBNAIL"),
    retry: false,
    staleTime: 45_000,
    gcTime: 0,
  });
  const [broken, setBroken] = useState<string | null>(null);
  if (!query.data || broken === query.data.url)
    return <div className="aspect-video rounded bg-muted" />;
  const url = query.data.url;
  return (
    <img
      src={url}
      alt={asset.altText || asset.originalFilename}
      referrerPolicy="no-referrer"
      className="aspect-video w-full rounded bg-muted object-contain"
      onError={() => setBroken(url)}
    />
  );
}
function Picker({ scope, multiple = false, onSelect, onClose }: Props & { scope: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const action = useRef<AbortController | null>(null);
  const [search, setSearch] = useState("");
  const [applied, setApplied] = useState("");
  const [page, setPage] = useState(1);
  const [ids, setIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
    return () => {
      action.current?.abort();
      if (node?.open) node.close();
    };
  }, []);
  const params: MediaListQuery = {
    page,
    limit: 12,
    sortBy: "createdAt",
    sortOrder: "desc",
    status: "READY",
    kind: "IMAGE",
    ...(applied ? { search: applied } : {}),
  };
  const query = useQuery({
    queryKey: mediaKeys.list(scope, params),
    queryFn: ({ signal }) => listMedia(params, signal),
    retry: false,
  });
  function toggle(id: string) {
    setError("");
    setIds((old) => toggleMediaSelection(old, id, multiple));
  }
  async function confirm() {
    if (action.current || !ids.length) return;
    const controller = new AbortController();
    action.current = controller;
    setBusy(true);
    setError("");
    try {
      for (const id of ids) {
        const result = await getMedia(id, controller.signal);
        if (result.data.status !== "READY" || result.data.kind !== "IMAGE")
          throw new Error("Selection no longer available");
      }
      const session = authStore.getState().session;
      if (controller.signal.aborted || session?.scopeId !== scope || session.user.role !== "ADMIN")
        return;
      onSelect([...ids]);
      onClose();
    } catch {
      if (!controller.signal.aborted)
        setError("Selection is no longer available. Close and select again.");
    } finally {
      action.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto max-h-[90vh] w-[min(94vw,760px)] space-y-4 overflow-auto rounded-lg border bg-background p-5 text-foreground shadow-xl backdrop:bg-black/50"
      aria-label="Select media"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Select media</h2>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
      </div>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setApplied(search.trim());
          setPage(1);
        }}
      >
        <input
          aria-label="Search ready images"
          className="min-w-0 flex-1 rounded border bg-background px-2"
          maxLength={100}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Button type="submit">Search</Button>
      </form>
      {query.isError ? (
        <p role="alert">Unable to load images.</p>
      ) : query.isPending ? (
        <p>Loading images...</p>
      ) : (
        <>
          {!query.data.data.length && <p>No ready images.</p>}
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
            {query.data.data.map((asset) => (
              <button
                type="button"
                key={asset.id}
                aria-pressed={ids.includes(asset.id)}
                disabled={
                  busy || (!ids.includes(asset.id) && multiple && ids.length >= MAX_MEDIA_SELECTION)
                }
                className="min-w-0 space-y-2 rounded border p-2 text-left aria-pressed:ring-2 aria-pressed:ring-primary"
                onClick={() => toggle(asset.id)}
              >
                <Thumbnail asset={asset} scope={scope} />
                <span className="block text-sm break-all">
                  {asset.title || asset.originalFilename}
                </span>
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              disabled={page <= 1 || busy}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </Button>
            <span>Page {page}</span>
            <Button
              variant="outline"
              disabled={!query.data.meta.pagination.hasNextPage || busy}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <span>
          {ids.length} selected{multiple ? ` (max ${MAX_MEDIA_SELECTION})` : ""}
        </span>
        <Button variant="outline" disabled={busy || !ids.length} onClick={() => setIds([])}>
          Clear
        </Button>
        <Button disabled={busy || !ids.length} onClick={() => void confirm()}>
          Confirm selection
        </Button>
      </div>
    </dialog>
  );
}
export function MediaPicker(props: Props) {
  const scope = useAuthStore((state) => state.session?.scopeId);
  const role = useAuthStore((state) => state.session?.user.role);
  return scope && role === "ADMIN" ? <Picker key={scope} scope={scope} {...props} /> : null;
}
