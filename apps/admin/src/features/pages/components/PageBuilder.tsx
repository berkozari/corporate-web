import { BlockTranslationManager } from "./BlockTranslationManager";
import { useRef, useState, type DragEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  PAGE_BLOCK_REGISTRY,
  createDefaultPageBlock,
  isPageBlockReady,
  pageBlockTypeSchema,
  pageBlockContentSchema,
  type PageBlockContent,
  type PageBlockKind,
  type ReorderPageBlocksInput,
} from "@corporate-web/contracts";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import { authStore } from "@/stores/auth.store";
import { ApiError } from "@/services/api/api-error";
import { getPage, pageKeys } from "../services/pages.api";
import {
  blockKeys,
  createBlock,
  deleteBlock,
  listBlocks,
  updateBlock,
  reorderBlocks,
} from "../services/blocks.api";
import { BlockConfigurationForm } from "./BlockConfigurationForm";
import { PagePreview } from "./PagePreview";
import { planBlockMove, sameBlockOrder } from "../utils/block-order";

type Props = {
  scope: string;
  pageId: string;
  onBack: () => void;
  onBusyChange: (busy: boolean) => void;
  onEditingChange?: (editing: boolean) => void;
};
type Action =
  | { kind: "add"; type: PageBlockKind }
  | { kind: "visibility"; id: string; enabled: boolean }
  | { kind: "delete"; id: string }
  | { kind: "content"; id: string; content: PageBlockContent }
  | { kind: "reorder"; order: ReorderPageBlocksInput };
const dragMime = "application/x-corporate-page-block";
const active = (scope: string) =>
  authStore.getState().session?.scopeId === scope &&
  authStore.getState().session?.user.role === "ADMIN";
function describeError(cause: unknown) {
  if (cause instanceof ApiError) {
    if (cause.status === 409 && cause.code === "BLOCK_ORDER_CONFLICT")
      return "Block order changed. Review the refreshed list before moving blocks again.";
    if (cause.status === 409)
      return "The page or block state changed, or the block limit was reached. Review the refreshed list.";
    if (cause.status === 400 || cause.status === 422)
      return "The server rejected the block content. Review the fields and selected media.";
    if (cause.status === 413) return "The block content is too large.";
    if (cause.status === 429)
      return "Request limit reached. Try again after the rate-limit window.";
    if (cause.status === 401 || cause.status === 403)
      return "Your session or permissions no longer allow this operation.";
  }
  return "The operation could not be confirmed. Review the refreshed list before trying again; do not add a duplicate block.";
}
function Builder({ scope, pageId, onBack, onBusyChange, onEditingChange }: Props) {
  const client = useQueryClient();
  const [type, setType] = useState<PageBlockKind>("HERO");
  const [preview, setPreview] = useState(false);
  const [localized, setLocalized] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; initial: PageBlockContent } | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const lock = useRef(false);
  const drag = useRef<{ id: string; order: string[] } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const query = useQuery({
    queryKey: blockKeys.list(scope, pageId),
    queryFn: async ({ signal }) => {
      const [page, blocks] = await Promise.all([
        getPage(pageId, signal),
        listBlocks(pageId, signal),
      ]);
      return { page: page.data, blocks: blocks.data };
    },
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const mutation = useMutation({
    retry: false,
    networkMode: "always",
    mutationFn: async (action: Action): Promise<string | null> => {
      if (!active(scope)) throw new Error("Session changed");
      switch (action.kind) {
        case "add":
          return (await createBlock(pageId, createDefaultPageBlock(action.type))).data.id;
        case "visibility":
          return (await updateBlock(pageId, action.id, { isEnabled: action.enabled })).data.id;
        case "content":
          return (await updateBlock(pageId, action.id, { content: action.content })).data.id;
        case "delete":
          await deleteBlock(pageId, action.id);
          return null;
        case "reorder":
          await reorderBlocks(pageId, action.order);
          return null;
      }
    },
  });
  const blocks = query.data?.blocks ?? [];
  const selected = blocks.find((block) => block.id === selectedId);
  const pendingDelete = blocks.find((block) => block.id === deleteId);
  const published = query.data?.page.status === "PUBLISHED";
  const ready = query.isSuccess && !query.isFetching && query.data?.page.status === "DRAFT";
  const canWrite = ready && !busy;
  const canManage = canWrite && !editing;
  const editTarget = editing ? blocks.find((block) => block.id === editing.id) : undefined;
  const staleEdit =
    !!editing &&
    (!editTarget ||
      query.data?.page.status !== "DRAFT" ||
      JSON.stringify(editTarget.content) !== JSON.stringify(editing.initial));
  function startEdit() {
    if (!canManage || pendingDelete || !selected || !active(scope) || lock.current) return;
    clearDrag();
    setMessage("");
    setError("");
    setEditing({ id: selected.id, initial: selected.content });
    onEditingChange?.(true);
  }
  function cancelEdit() {
    if (lock.current || busy) return;
    setEditing(null);
    setError("");
    onEditingChange?.(false);
  }
  const incomplete = blocks.filter(
    (block) => block.isEnabled && !isPageBlockReady(block.content),
  ).length;
  async function run(action: Action) {
    if (lock.current || !canWrite || !active(scope)) return;
    if (action.kind === "content") {
      if (!editing || editing.id !== action.id || staleEdit || pendingDelete) return;
      const parsed = pageBlockContentSchema.safeParse(action.content);
      if (
        !parsed.success ||
        parsed.data.type !== editing.initial.type ||
        parsed.data.schemaVersion !== editing.initial.schemaVersion
      )
        return;
    } else if (editing) return;
    if (action.kind === "add" && blocks.length >= 100) return;
    if (
      (action.kind === "visibility" || action.kind === "delete") &&
      !blocks.some((block) => block.id === action.id)
    )
      return;
    if (action.kind === "reorder") {
      if (pendingDelete) return;
      if (
        !sameBlockOrder(
          action.order.expectedBlockIds,
          blocks.map((block) => block.id),
        )
      ) {
        setMessage("");
        setError("Block order changed. Review the refreshed list before moving blocks again.");
        return;
      }
    }
    clearDrag();
    lock.current = true;
    setBusy(true);
    onBusyChange(true);
    setMessage("");
    setError("");
    try {
      const id = await mutation.mutateAsync(action);
      if (active(scope)) {
        if (action.kind === "content") {
          setEditing(null);
          onEditingChange?.(false);
        }
        if (id) setSelectedId(id);
        else if (action.kind === "delete" && selectedId === action.id) setSelectedId(null);
        setMessage(
          action.kind === "add"
            ? "Block added."
            : action.kind === "delete"
              ? "Block deleted."
              : action.kind === "reorder"
                ? "Block order saved."
                : action.kind === "content"
                  ? "Block content saved."
                  : "Visibility saved.",
        );
      }
    } catch (cause) {
      if (active(scope)) setError(describeError(cause));
    } finally {
      try {
        if (active(scope)) {
          setDeleteId(null);
          await client.invalidateQueries({ queryKey: pageKeys.root(scope), refetchType: "none" });
          if (active(scope)) await query.refetch();
        }
      } finally {
        lock.current = false;
        setBusy(false);
        onBusyChange(false);
      }
    }
  }
  const canReorder = canManage && !pendingDelete && blocks.length > 1;
  function clearDrag() {
    drag.current = null;
    setDragId(null);
  }
  function move(sourceId: string, targetId: string) {
    if (!canReorder) return;
    const order = planBlockMove(
      blocks.map((block) => block.id),
      sourceId,
      targetId,
    );
    if (order) void run({ kind: "reorder", order });
  }
  function startDrag(event: DragEvent<HTMLElement>, id: string) {
    if (!canReorder || lock.current || !active(scope)) {
      event.preventDefault();
      return;
    }
    drag.current = { id, order: blocks.map((block) => block.id) };
    setDragId(id);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(dragMime, id);
  }
  function allowDrop(event: DragEvent<HTMLElement>, targetId: string) {
    if (!canReorder || !drag.current || drag.current.id === targetId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }
  function drop(event: DragEvent<HTMLElement>, targetId: string) {
    const snapshot = drag.current;
    if (!snapshot) return;
    event.preventDefault();
    clearDrag();
    if (!canReorder || event.dataTransfer.getData(dragMime) !== snapshot.id) return;
    const order = planBlockMove(snapshot.order, snapshot.id, targetId);
    if (order) void run({ kind: "reorder", order });
  }
  if (localized) {
    return (
      <BlockTranslationManager
        scope={scope}
        pageId={pageId}
        onBack={() => {
          setLocalized(false);
          void query.refetch();
        }}
        onBusyChange={onBusyChange}
        onEditingChange={(value) => onEditingChange?.(value)}
      />
    );
  }

  if (preview) {
    return (
      <div className="space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">Page preview</h1>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => setPreview(false)}>
              Back to builder
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              Refresh preview
            </Button>
          </div>
        </header>
        {query.isFetching ? (
          <p role="status">Loading preview...</p>
        ) : query.isSuccess && query.data ? (
          <PagePreview page={query.data.page} blocks={query.data.blocks} scope={scope} />
        ) : (
          <p role="alert">Unable to load preview. Refresh to try again.</p>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Page Builder</h1>
          <p className="text-sm break-words text-muted-foreground">
            {query.data?.page.title ?? "Loading page"}
            {query.data ? ` · ${query.data.page.status}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={!query.isSuccess || query.isFetching || busy || !!editing || !!pendingDelete}
            onClick={() => {
              if (lock.current || !active(scope) || editing || pendingDelete) return;
              clearDrag();
              setPreview(true);
              void query.refetch();
            }}
          >
            Preview page
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!query.isSuccess || query.isFetching || busy || !!editing || !!deleteId}
            onClick={() => {
              if (!lock.current && !editing && !deleteId && active(scope)) {
                setLocalized(true);
              }
            }}
          >
            Turkish blocks (TR)
          </Button>

          <Button type="button" variant="outline" disabled={busy || !!editing} onClick={onBack}>
            Back to pages
          </Button>
        </div>
      </header>
      {published && (
        <p className="rounded-md border p-3 text-sm">
          Published pages are read-only. Unpublish from the page editor to manage blocks.
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          Block type
          <select
            className="block rounded-md border border-input bg-background px-3 py-2"
            value={type}
            disabled={!canManage || !!pendingDelete || blocks.length >= 100}
            onChange={(event) => setType(pageBlockTypeSchema.parse(event.target.value))}
          >
            {pageBlockTypeSchema.options.map((kind) => (
              <option key={kind} value={kind}>
                {PAGE_BLOCK_REGISTRY[kind].label}
              </option>
            ))}
          </select>
        </label>
        <Button
          type="button"
          disabled={!canManage || !!pendingDelete || blocks.length >= 100}
          onClick={() => void run({ kind: "add", type })}
        >
          Add block
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy || query.isFetching}
          onClick={() => void query.refetch()}
        >
          Refresh blocks
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Block operations are saved immediately. Drag the handle onto another block or use Move up
        and Move down. Select Edit content to make content changes, then save or cancel.
      </p>
      {query.isError && query.data && (
        <p role="alert">Unable to refresh the page or blocks. Refresh before making changes.</p>
      )}
      {query.isError && !query.data ? (
        <p role="alert">Unable to load the page or blocks. Refresh before making changes.</p>
      ) : query.isPending ? (
        <p role="status">Loading blocks...</p>
      ) : (
        <>
          <p className="text-sm">
            {blocks.length}/100 blocks · {incomplete} enabled blocks need content before
            publication.
          </p>
          {pendingDelete && (
            <section
              aria-labelledby="block-delete-heading"
              className="space-y-3 rounded-lg border p-4"
            >
              <h2 id="block-delete-heading" className="font-semibold">
                Delete {PAGE_BLOCK_REGISTRY[pendingDelete.content.type].label} block?
              </h2>
              <p className="text-sm">
                This permanently removes the block and its references, not the media files.
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setDeleteId(null)}
                >
                  Cancel delete
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={!canWrite}
                  onClick={() => void run({ kind: "delete", id: pendingDelete.id })}
                >
                  Confirm delete
                </Button>
              </div>
            </section>
          )}
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <section className="space-y-2" aria-label="Page blocks">
              {blocks.length === 0 ? (
                <p className="rounded-md border p-4 text-sm text-muted-foreground">
                  No blocks yet.
                </p>
              ) : (
                <ol className="space-y-2">
                  {blocks.map((block, index) => (
                    <li
                      key={block.id}
                      className={`space-y-2 rounded-md border p-3 ${dragId && dragId !== block.id && canReorder ? "hover:border-primary" : ""}`}
                      onDragOver={(event) => allowDrop(event, block.id)}
                      onDrop={(event) => drop(event, block.id)}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        {!published && (
                          <span
                            draggable={canReorder}
                            onDragStart={(event) => startDrag(event, block.id)}
                            onDragEnd={clearDrag}
                            title="Drag block to reorder"
                            aria-hidden="true"
                            className={
                              canReorder
                                ? "cursor-grab rounded border px-2 py-1 select-none active:cursor-grabbing"
                                : "rounded border px-2 py-1 opacity-50 select-none"
                            }
                          >
                            ⠿
                          </span>
                        )}
                        <div className="min-w-0">
                          <h2 className="font-medium">
                            {block.position + 1}. {PAGE_BLOCK_REGISTRY[block.content.type].label}
                          </h2>
                          <p className="text-xs text-muted-foreground">
                            {block.isEnabled ? "Enabled" : "Disabled"} ·{" "}
                            {isPageBlockReady(block.content)
                              ? "Content ready"
                              : "Incomplete content"}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-pressed={selectedId === block.id}
                          disabled={busy || !!editing || !!pendingDelete}
                          onClick={() => setSelectedId(block.id)}
                        >
                          Details
                        </Button>
                      </div>
                      {!published && (
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={!canReorder || index === 0}
                            aria-label={`Move block ${index + 1} up`}
                            onClick={() => {
                              const target = blocks[index - 1];
                              if (target) move(block.id, target.id);
                            }}
                          >
                            Move up
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={!canReorder || index === blocks.length - 1}
                            aria-label={`Move block ${index + 1} down`}
                            onClick={() => {
                              const target = blocks[index + 1];
                              if (target) move(block.id, target.id);
                            }}
                          >
                            Move down
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={!canManage || !!pendingDelete}
                            onClick={() =>
                              void run({
                                kind: "visibility",
                                id: block.id,
                                enabled: !block.isEnabled,
                              })
                            }
                          >
                            {block.isEnabled ? "Disable" : "Enable"}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            disabled={!canManage || !!pendingDelete}
                            onClick={() => setDeleteId(block.id)}
                          >
                            Delete block
                          </Button>
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </section>
            <section
              className="min-w-0 space-y-2 rounded-lg border p-4"
              aria-label="Block configuration"
            >
              <h2 className="font-semibold">Block configuration</h2>
              {editing ? (
                <>
                  <p className="text-sm">
                    {PAGE_BLOCK_REGISTRY[editing.initial.type].label} · Schema v
                    {editing.initial.schemaVersion}
                  </p>
                  <BlockConfigurationForm
                    key={editing.id}
                    initial={editing.initial}
                    disabled={!canWrite || staleEdit}
                    busy={busy}
                    stale={staleEdit}
                    onSave={(content) => void run({ kind: "content", id: editing.id, content })}
                    onCancel={cancelEdit}
                  />
                </>
              ) : selected ? (
                <>
                  <p className="text-sm">
                    {PAGE_BLOCK_REGISTRY[selected.content.type].label} · Schema v
                    {selected.content.schemaVersion}
                  </p>
                  <pre className="max-h-96 overflow-auto rounded-md bg-muted p-3 text-xs break-all whitespace-pre-wrap">
                    {JSON.stringify(selected.content.data, null, 2)}
                  </pre>
                  {!published && (
                    <Button
                      type="button"
                      disabled={!canManage || !!pendingDelete}
                      onClick={startEdit}
                    >
                      Edit content
                    </Button>
                  )}
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Select a block to inspect its configuration.
                </p>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
export function PageBuilder(props: Props) {
  const scope = useAuthStore((state) => state.session?.scopeId);
  const role = useAuthStore((state) => state.session?.user.role);
  return scope === props.scope && role === "ADMIN" ? (
    <Builder key={`${scope}:${props.pageId}`} {...props} />
  ) : null;
}
