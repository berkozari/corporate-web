import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  PAGE_BLOCK_REGISTRY,
  createDefaultPageBlock,
  type PageBlockContent,
  type PageBlockDataResponse,
} from "@corporate-web/contracts";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import { authStore } from "@/stores/auth.store";
import { ApiError } from "@/services/api/api-error";
import { getPage, pageKeys } from "../services/pages.api";
import { listBlocks } from "../services/blocks.api";
import { listTranslations } from "../services/translations.api";
import {
  blockTranslationKeys,
  listBlockTranslations,
  saveBlockTranslation,
  deleteBlockTranslation,
} from "../services/block-translations.api";
import { BlockConfigurationForm } from "./BlockConfigurationForm";
import { PagePreview } from "./PagePreview";

type Props = {
  scope: string;
  pageId: string;
  onBack: () => void;
  onBusyChange: (busy: boolean) => void;
  onEditingChange: (editing: boolean) => void;
};

type Editing = {
  blockId: string;
  initial: PageBlockContent;
  exists: boolean;
};

function active(scope: string) {
  const session = authStore.getState().session;

  return session?.scopeId === scope && session.user.role === "ADMIN";
}

function describeError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 409) {
      return "Block, page or media state conflict.";
    }

    if (error.status === 401 || error.status === 403) {
      return "Your session does not allow this operation.";
    }

    if (error.status === 400 || error.status === 413) {
      return "The server rejected the translated content.";
    }

    if (error.status === 404) {
      return "The block, translation or selected media was not found.";
    }
  }

  return "The operation could not be confirmed.";
}

function Manager({ scope, pageId, onBack, onBusyChange, onEditingChange }: Props) {
  const client = useQueryClient();
  const lock = useRef(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [busy, setBusy] = useState(false);
  const [needsReview, setNeedsReview] = useState(false);
  const [preview, setPreview] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const query = useQuery({
    queryKey: blockTranslationKeys.list(scope, pageId),
    queryFn: async ({ signal }) => {
      const [page, blocks, translations, pageTranslations] = await Promise.all([
        getPage(pageId, signal),
        listBlocks(pageId, signal),
        listBlockTranslations(pageId, signal),
        listTranslations(pageId, signal),
      ]);

      return {
        page: page.data,
        blocks: blocks.data,
        translations: translations.data,
        pageTranslation: pageTranslations.data.find((row) => row.locale === "tr") ?? null,
      };
    },
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const data = query.data;
  const ready = query.isSuccess && !query.isFetching && !!data;

  const writable = ready && data?.page.status === "DRAFT";

  const blocks = data?.blocks ?? [];
  const translations = data?.translations ?? [];

  const selected = blocks.find((block) => block.id === selectedId);

  const translated = translations.find((row) => row.blockId === selectedId);

  function start(block: PageBlockDataResponse, copyOriginal: boolean) {
    if (!writable || lock.current || editing || needsReview || !active(scope)) return;

    const row = translations.find((item) => item.blockId === block.id);

    setEditing({
      blockId: block.id,
      exists: !!row,
      initial:
        row?.content ?? (copyOriginal ? block.content : createDefaultPageBlock(block.content.type)),
    });

    setMessage("");
    setError("");
    onEditingChange(true);
  }

  async function reload() {
    if (!active(scope)) return;

    const result = await query.refetch();

    if (active(scope) && result.isSuccess) {
      setNeedsReview(false);
    }
  }

  async function cancel() {
    if (lock.current) return;

    if (!window.confirm("Discard local block translation changes?")) {
      return;
    }

    setEditing(null);
    onEditingChange(false);
    setError("");

    if (needsReview) await reload();
  }

  async function run(action: () => Promise<unknown>, success: string) {
    if (lock.current || !writable || needsReview || !active(scope)) return;

    lock.current = true;
    setBusy(true);
    onBusyChange(true);
    setMessage("");
    setError("");

    try {
      await action();

      if (!active(scope)) return;

      setEditing(null);
      onEditingChange(false);
      setMessage(success);

      await client.invalidateQueries({
        queryKey: pageKeys.root(scope),
        refetchType: "none",
      });

      const result = await query.refetch();

      if (active(scope) && !result.isSuccess) {
        setNeedsReview(true);
        setError("Saved data could not be refreshed. Reload before editing.");
      }
    } catch (cause) {
      if (active(scope)) {
        setNeedsReview(true);
        setError(`${describeError(cause)} Review saved data before retrying.`);

        await client.invalidateQueries({
          queryKey: pageKeys.root(scope),
          refetchType: "none",
        });
      }
    } finally {
      lock.current = false;

      if (active(scope)) {
        setBusy(false);
        onBusyChange(false);
      }
    }
  }

  function save(content: PageBlockContent) {
    if (!editing) return;

    void run(
      () => saveBlockTranslation(pageId, editing.blockId, content, editing.exists),
      "Block translation saved.",
    );
  }

  function remove() {
    if (!selected || !translated || editing || !writable) return;

    if (!window.confirm("Delete this Turkish block translation?")) {
      return;
    }

    void run(() => deleteBlockTranslation(pageId, selected.id), "Block translation deleted.");
  }

  const localizedBlocks = blocks.flatMap((block) => {
    const row = translations.find((item) => item.blockId === block.id);

    return row ? [{ ...block, content: row.content }] : [];
  });

  const missingEnabled = blocks.filter(
    (block) => block.isEnabled && !translations.some((row) => row.blockId === block.id),
  ).length;

  const locked = busy || !!editing;

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Turkish block translations</h1>
          {ready && (
            <p className="text-sm text-muted-foreground">
              {data.page.title} · {data.page.status}
            </p>
          )}
        </div>

        <Button
          type="button"
          variant="outline"
          disabled={locked}
          onClick={() => {
            if (!lock.current) onBack();
          }}
        >
          English blocks (EN)
        </Button>
      </header>

      {message && <p role="status">{message}</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}

      {!ready ? (
        query.isFetching ? (
          <p role="status">Loading block translations...</p>
        ) : (
          <div className="space-y-2">
            <p role="alert">Unable to load block translations.</p>
            <Button
              disabled={locked}
              onClick={() => {
                void reload();
              }}
            >
              Retry
            </Button>

            {editing && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  void cancel();
                }}
              >
                Cancel content edit
              </Button>
            )}
          </div>
        )
      ) : (
        <>
          <p className="text-sm">
            {localizedBlocks.length}/{blocks.length} blocks translated
          </p>

          {!writable && (
            <p className="rounded-md border p-3 text-sm">
              Published page. Unpublish before editing.
            </p>
          )}

          {needsReview && !editing && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                void reload();
              }}
            >
              Reload block translations
            </Button>
          )}

          {preview ? (
            <div className="space-y-4">
              <Button variant="outline" onClick={() => setPreview(false)}>
                Back to Turkish blocks
              </Button>

              <p className="text-sm text-muted-foreground">
                Turkish saved content only. No automatic English fallback. Missing enabled blocks:{" "}
                {missingEnabled}.
              </p>

              <PagePreview
                scope={scope}
                page={{
                  ...data.page,
                  title: data.pageTranslation?.title ?? "Missing Turkish page translation",
                  slug: data.pageTranslation?.slug ?? "",
                  body: data.pageTranslation?.body ?? "",
                  seoTitle: data.pageTranslation?.seoTitle ?? null,
                  seoDescription: data.pageTranslation?.seoDescription ?? null,
                }}
                blocks={localizedBlocks}
              />
            </div>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={locked || needsReview}
                onClick={() => setPreview(true)}
              >
                Preview Turkish content
              </Button>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-2">
                  {blocks.map((block) => {
                    const exists = translations.some((row) => row.blockId === block.id);

                    return (
                      <button
                        type="button"
                        key={block.id}
                        disabled={locked}
                        aria-pressed={selectedId === block.id}
                        onClick={() => setSelectedId(block.id)}
                        className="w-full space-y-1 rounded-md border p-3 text-left aria-pressed:bg-muted"
                      >
                        <span className="block font-medium">
                          {block.position + 1}. {PAGE_BLOCK_REGISTRY[block.content.type].label}
                        </span>

                        <span className="block text-xs text-muted-foreground">
                          {exists ? "Translation exists" : "Missing translation"}
                          {" · "}
                          {block.isEnabled ? "Enabled" : "Disabled"}
                        </span>
                      </button>
                    );
                  })}

                  {!blocks.length && (
                    <p className="text-sm text-muted-foreground">
                      Add blocks in the English builder first.
                    </p>
                  )}
                </div>

                <div className="min-w-0 space-y-3 rounded-lg border p-4">
                  {!selected ? (
                    <p>Select a block to manage its translation.</p>
                  ) : (
                    <>
                      <h2 className="font-semibold">
                        {PAGE_BLOCK_REGISTRY[selected.content.type].label}
                        {" · TR"}
                      </h2>

                      {editing ? (
                        <BlockConfigurationForm
                          key={editing.blockId}
                          initial={editing.initial}
                          allowUnchanged={!editing.exists}
                          disabled={busy || !writable || needsReview}
                          busy={busy}
                          stale={needsReview || !writable}
                          onSave={save}
                          onCancel={() => {
                            void cancel();
                          }}
                        />
                      ) : (
                        <>
                          <details>
                            <summary className="cursor-pointer text-sm">
                              Original English content
                            </summary>
                            <pre className="max-h-60 overflow-auto rounded-md bg-muted p-2 text-xs break-all whitespace-pre-wrap">
                              {JSON.stringify(selected.content.data, null, 2)}
                            </pre>
                          </details>

                          {translated && (
                            <pre className="max-h-60 overflow-auto rounded-md bg-muted p-2 text-xs break-all whitespace-pre-wrap">
                              {JSON.stringify(translated.content.data, null, 2)}
                            </pre>
                          )}

                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              disabled={!writable || busy || needsReview}
                              onClick={() => start(selected, false)}
                            >
                              {translated ? "Edit block translation" : "Create block translation"}
                            </Button>

                            {!translated && (
                              <Button
                                type="button"
                                variant="outline"
                                disabled={!writable || busy || needsReview}
                                onClick={() => start(selected, true)}
                              >
                                Copy original content
                              </Button>
                            )}

                            {translated && (
                              <Button
                                type="button"
                                variant="destructive"
                                disabled={!writable || busy || needsReview}
                                onClick={remove}
                              >
                                Delete block translation
                              </Button>
                            )}
                          </div>
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}

export function BlockTranslationManager(props: Props) {
  const scope = useAuthStore((state) => state.session?.scopeId);
  const role = useAuthStore((state) => state.session?.user.role);

  return scope === props.scope && role === "ADMIN" ? (
    <Manager key={`${scope}:${props.pageId}`} {...props} />
  ) : null;
}
