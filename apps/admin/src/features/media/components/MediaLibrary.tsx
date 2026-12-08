import { DeleteMediaAction } from "./MediaActions";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  mediaStatusSchema,
  type MediaAssetData,
  type MediaListQuery,
  type MediaVariantKind,
} from "@corporate-web/contracts";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import { authStore } from "@/stores/auth.store";
import {
  getMedia,
  getPreview,
  listMedia,
  mediaKeys,
  shouldPoll,
  updateMedia,
  uploadMedia,
} from "../services/media.api";

const field = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm";
const active = (scope: string) =>
  authStore.getState().session?.scopeId === scope &&
  authStore.getState().session?.user.role === "ADMIN";
function Preview({
  scope,
  asset,
  variant,
}: {
  scope: string;
  asset: MediaAssetData;
  variant: MediaVariantKind;
}) {
  const available = asset.status === "READY" && asset.variants.some((v) => v.kind === variant);
  const query = useQuery({
    queryKey: mediaKeys.preview(scope, asset.id, variant),
    queryFn: ({ signal }) => getPreview(asset.id, variant, signal),
    enabled: available,
    retry: false,
    staleTime: 45_000,
    gcTime: 0,
    refetchOnWindowFocus: true,
  });
  const [broken, setBroken] = useState<string | null>(null);
  if (!available)
    return (
      <div className="flex aspect-video items-center justify-center rounded bg-muted text-sm">
        {asset.status}
      </div>
    );
  if (query.isError || (query.data && broken === query.data.url))
    return (
      <div className="flex aspect-video items-center justify-center rounded bg-muted">
        <Button
          variant="outline"
          onClick={() => {
            setBroken(null);
            void query.refetch();
          }}
        >
          Reload preview
        </Button>
      </div>
    );
  if (!query.data)
    return <div className="aspect-video rounded bg-muted" aria-label="Loading preview" />;
  const preview = query.data;
  return (
    <img
      src={preview.url}
      alt={asset.altText || asset.originalFilename}
      referrerPolicy="no-referrer"
      loading="eager"
      className="aspect-video w-full rounded bg-muted object-contain"
      onError={() => setBroken(preview.url)}
    />
  );
}
function MetadataForm({ asset, scope }: { asset: MediaAssetData; scope: string }) {
  const [title, setTitle] = useState(asset.title ?? "");
  const [alt, setAlt] = useState(asset.altText ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const client = useQueryClient();
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || !active(scope)) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      await updateMedia(asset.id, { title: title.trim() || null, altText: alt.trim() || null });
      if (active(scope)) {
        setMessage("Saved.");
        await client.invalidateQueries({ queryKey: mediaKeys.root(scope) });
      }
    } catch {
      setMessage("Save could not be confirmed. Refresh before retrying.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <form className="space-y-3" onSubmit={(event) => void save(event)}>
      <label className="block text-sm">
        Title
        <input
          className={field}
          value={title}
          maxLength={255}
          disabled={busy}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className="block text-sm">
        Alt text
        <textarea
          className={field}
          value={alt}
          maxLength={500}
          disabled={busy}
          onChange={(e) => setAlt(e.target.value)}
        />
      </label>
      <Button type="submit" disabled={busy}>
        Save metadata
      </Button>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
function Details({ scope, id, close }: { scope: string; id: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
    return () => {
      if (node?.open) node.close();
    };
  }, []);
  const detail = useQuery({
    queryKey: mediaKeys.detail(scope, id),
    queryFn: ({ signal }) => getMedia(id, signal),
    retry: false,
    refetchInterval: (q) =>
      shouldPoll(q.state.data ? [q.state.data.data.status] : []) && q.state.status !== "error"
        ? 5000
        : false,
  });
  const asset = detail.data?.data;
  return (
    <dialog
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      className="m-auto max-h-[90vh] w-[min(92vw,640px)] space-y-4 overflow-auto rounded-lg border bg-background p-6 text-foreground shadow-xl backdrop:bg-black/50"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Media details</h2>
        <Button variant="outline" onClick={close}>
          Close
        </Button>
      </div>
      {detail.isError ? (
        <p role="alert">Unable to load media.</p>
      ) : !asset ? (
        <p role="status">Loading...</p>
      ) : (
        <>
          <Preview scope={scope} asset={asset} variant="LARGE" />
          <DeleteMediaAction asset={asset} scope={scope} close={close} />
          <p className="font-medium break-all">{asset.originalFilename}</p>
          <p className="text-sm text-muted-foreground">
            {asset.status} · {asset.width ?? "–"} × {asset.height ?? "–"} ·{" "}
            {(asset.sizeBytes ?? asset.expectedSizeBytes).toLocaleString()} bytes
          </p>
          {["UPLOADED", "PROCESSING", "READY"].includes(asset.status) && (
            <MetadataForm key={asset.id} asset={asset} scope={scope} />
          )}
        </>
      )}
    </dialog>
  );
}
function Library({ scope }: { scope: string }) {
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [status, setStatus] = useState<MediaListQuery["status"]>();
  const [page, setPage] = useState(1);
  const [grid, setGrid] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [percentage, setPercentage] = useState(0);
  const [phase, setPhase] = useState("");
  const [error, setError] = useState("");
  const upload = useRef<AbortController | null>(null);
  useEffect(() => () => upload.current?.abort(), []);
  const params: MediaListQuery = {
    page,
    limit: 12,
    sortBy: "createdAt",
    sortOrder: "desc",
    ...(appliedSearch ? { search: appliedSearch } : {}),
    ...(status ? { status } : {}),
  };
  const query = useQuery({
    queryKey: mediaKeys.list(scope, params),
    queryFn: ({ signal }) => listMedia(params, signal),
    retry: false,
    refetchInterval: (q) =>
      q.state.status !== "error" && shouldPoll(q.state.data?.data.map((a) => a.status) ?? [])
        ? 5000
        : false,
  });
  async function start(file: File | undefined) {
    if (!file || upload.current || !active(scope)) return;
    const controller = new AbortController();
    upload.current = controller;
    setBusy(true);
    setError("");
    setPercentage(0);
    try {
      await uploadMedia(scope, file, controller.signal, setPercentage, setPhase);
      if (active(scope)) {
        setPage(1);
        setAppliedSearch("");
        setSearch("");
        setStatus(undefined);
        setPhase("Upload verified. Waiting for processing.");
      }
    } catch {
      if (active(scope)) {
        setError(
          controller.signal.aborted
            ? "Upload cancelled. Refresh to check its final state."
            : "Upload could not be confirmed. Check file type, size, storage/CORS and refresh before retrying.",
        );
        setPhase("");
      }
    } finally {
      upload.current = null;
      setBusy(false);
      if (active(scope)) await client.invalidateQueries({ queryKey: mediaKeys.root(scope) });
    }
  }
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Media Library</h1>
        <p className="text-sm text-muted-foreground">Upload and organize private image assets.</p>
      </div>
      <section
        className="space-y-3 rounded-lg border border-dashed p-5"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files.length === 1) void start(e.dataTransfer.files[0]);
          else setError("Select one image at a time.");
        }}
      >
        <label className="block text-sm font-medium">
          Drop an image here or choose a file
          <input
            className="mt-2 block w-full text-sm"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              void start(file);
            }}
          />
        </label>
        <p className="text-xs text-muted-foreground">
          JPEG, PNG, WebP · Up to 8 MiB · One file at a time
        </p>
        {busy && (
          <>
            <progress
              className="w-full"
              max={100}
              value={percentage}
              aria-label="Upload progress"
            />
            <Button variant="outline" onClick={() => upload.current?.abort()}>
              Cancel upload
            </Button>
          </>
        )}
        {phase && (
          <p role="status">
            {phase}
            {busy ? ` (${percentage}%)` : ""}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </section>
      <div className="flex flex-wrap items-end gap-3">
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setAppliedSearch(search.trim());
            setPage(1);
          }}
        >
          <label className="text-sm">
            Search
            <input
              className={field}
              maxLength={100}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <Button type="submit">Search</Button>
        </form>
        <label className="text-sm">
          Status
          <select
            className={field}
            value={status ?? ""}
            onChange={(e) => {
              setStatus(e.target.value ? mediaStatusSchema.parse(e.target.value) : undefined);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {mediaStatusSchema.options.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <Button variant="outline" onClick={() => setGrid(!grid)}>
          {grid ? "List view" : "Grid view"}
        </Button>
        <Button variant="outline" disabled={query.isFetching} onClick={() => void query.refetch()}>
          Refresh
        </Button>
      </div>
      {query.isError ? (
        <p role="alert">Unable to load media. Refresh to retry.</p>
      ) : query.isPending ? (
        <p role="status">Loading media...</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{query.data.meta.pagination.total} assets</p>
          {query.data.data.length === 0 && <p>No media found.</p>}
          <div className={grid ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-3" : "space-y-2"}>
            {query.data.data.map((asset) => (
              <article
                key={asset.id}
                className={
                  grid
                    ? "min-w-0 space-y-2 rounded-lg border p-3"
                    : "flex min-w-0 items-center gap-3 rounded-lg border p-3"
                }
              >
                <div className={grid ? "w-full" : "w-24 shrink-0"}>
                  <Preview scope={scope} asset={asset} variant="THUMBNAIL" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium break-all">{asset.title || asset.originalFilename}</p>
                  <p className="text-xs text-muted-foreground">
                    {asset.status} · {asset.kind}
                  </p>
                </div>
                <Button variant="outline" onClick={() => setSelected(asset.id)}>
                  Details
                </Button>
              </article>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              disabled={page <= 1 || query.isFetching}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </Button>
            <span>Page {page}</span>
            <Button
              variant="outline"
              disabled={!query.data.meta.pagination.hasNextPage || query.isFetching}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        </>
      )}
      {selected && (
        <Details key={selected} scope={scope} id={selected} close={() => setSelected(null)} />
      )}
    </div>
  );
}
export function MediaLibrary() {
  const scope = useAuthStore((state) => state.session?.scopeId);
  const role = useAuthStore((state) => state.session?.user.role);
  return scope && role === "ADMIN" ? <Library key={scope} scope={scope} /> : null;
}
