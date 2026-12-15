import { CorporateImport } from "./CorporateImport";
import { useEffect, useRef, useState } from "react";
import { useBlocker } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import {
  createDefaultPageBlock,
  pageBlockTypeSchema,
  type PageBlockKind,
  type PageTranslationInput,
  type RevisionSnapshot,
} from "@corporate-web/contracts";
import { Button } from "@/components/ui/button";
import { authStore } from "@/stores/auth.store";
import { ApiError } from "@/services/api/api-error";
import { PageMediaFields } from "./PageMediaFields";
import { pageKeys } from "../services/pages.api";
import * as api from "../services/revisions.api";
import { prepareRevisionSnapshot, revisionMedia, scheduleUtc } from "../utils/revision-editor";

const field = "w-full rounded-md border border-input bg-background p-2 text-sm";
const active = (scope: string) =>
  authStore.getState().session?.scopeId === scope &&
  authStore.getState().session?.user.role === "ADMIN";
const blankPage: PageTranslationInput = {
  title: "",
  slug: "",
  body: "",
  seoTitle: null,
  seoDescription: null,
};
function PageFields({
  label,
  value,
  change,
}: {
  label: string;
  value: PageTranslationInput;
  change: (value: PageTranslationInput) => void;
}) {
  return (
    <fieldset className="space-y-2 rounded-md border p-3">
      <legend className="px-1 font-medium">{label}</legend>
      {(["title", "slug", "body", "seoTitle", "seoDescription"] as const).map((key) => (
        <label key={key} className="block text-sm">
          {key}
          {key === "body" || key === "seoDescription" ? (
            <textarea
              className={field}
              rows={key === "body" ? 6 : 2}
              value={value[key] ?? ""}
              onChange={(e) =>
                change({
                  ...value,
                  [key]: key === "seoDescription" && !e.target.value ? null : e.target.value,
                })
              }
            />
          ) : (
            <input
              className={field}
              value={value[key] ?? ""}
              onChange={(e) =>
                change({
                  ...value,
                  [key]: key === "seoTitle" && !e.target.value ? null : e.target.value,
                })
              }
            />
          )}
        </label>
      ))}
    </fieldset>
  );
}
async function load(id: string, signal: AbortSignal) {
  const [working, latest, history] = await Promise.all([
    api.getWorkingRevision(id, signal),
    api.getLatestRevision(id, signal),
    api.getRevisionHistory(id, undefined, signal),
  ]);
  const execution =
    working?.data.state === "SCHEDULED" ? await api.getRevisionExecution(id, signal) : null;
  // These reads are separate HTTP transactions. Never combine mismatched versions for a mutation.
  if (
    working?.data.state === "SCHEDULED" &&
    (!execution ||
      execution.data.revisionId !== working.data.id ||
      execution.data.revisionVersion !== working.data.lockVersion)
  )
    throw new Error("Schedule changed while loading; refresh");
  if (
    history.data.items[0] &&
    working &&
    !history.data.items.some(
      (row) =>
        row.id === working.data.id &&
        row.lockVersion === working.data.lockVersion &&
        !row.archivedAt,
    )
  )
    throw new Error("Revision changed while loading; refresh");
  return {
    working: working?.data ?? null,
    latest: latest?.data ?? null,
    history: history.data,
    execution: execution?.data ?? null,
  };
}
type WorkspaceData = Awaited<ReturnType<typeof load>>;
type Token = Awaited<ReturnType<typeof api.issueRevisionPreview>>["data"];
function Workspace({
  scope,
  id,
  data,
  refresh,
  close,
}: {
  scope: string;
  id: string;
  data: WorkspaceData;
  refresh: () => Promise<unknown>;
  close: () => void;
}) {
  const client = useQueryClient();
  const revision = data.working;
  const [snapshot, setSnapshot] = useState<RevisionSnapshot | null>(
    () => revision?.snapshot ?? null,
  );
  const initialBlocks = JSON.stringify(revision?.snapshot.blocks ?? [], null, 2);
  const [blocks, setBlocks] = useState(initialBlocks);
  const [media, setMedia] = useState(() =>
    revisionMedia(
      id,
      revision?.snapshot ?? { page: blankPage, translations: [], blocks: [], mediaReferences: [] },
    ),
  );
  const [blockType, setBlockType] = useState<PageBlockKind>("HERO");
  const [note, setNote] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [locale, setLocale] = useState<"en" | "tr">("en");
  const [token, setToken] = useState<Token | null>(null);
  const [history, setHistory] = useState(data.history);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const dirty =
    !!revision &&
    (JSON.stringify(snapshot) !== JSON.stringify(revision.snapshot) ||
      blocks !== initialBlocks ||
      JSON.stringify(media) !== JSON.stringify(revisionMedia(id, revision.snapshot)));
  const disabled = busy || uncertain || !active(scope);
  const blocker = useBlocker(() => active(scope) && (dirty || busy));
  useEffect(() => {
    if (!dirty && !busy) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty, busy]);
  function changeSnapshot(next: RevisionSnapshot) {
    setSnapshot(next);
  }
  async function run(action: () => Promise<unknown>, reload = true, allowUncertain = false) {
    if (lock.current || !active(scope) || (uncertain && !allowUncertain)) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
      if (!active(scope)) return;
      if (reload) {
        setToken(null);
        await client.invalidateQueries({ queryKey: pageKeys.root(scope), refetchType: "none" });
        if (active(scope)) await refresh();
      }
    } catch (cause) {
      if (!active(scope)) return;
      if (cause instanceof z.ZodError || cause instanceof SyntaxError) {
        setError("Invalid input. Check required fields, block JSON, UUIDs and timezone.");
      } else if (cause instanceof ApiError) {
        setError(
          cause.status === 409
            ? "Conflict or content not ready. Reload and review the current revision."
            : `Request failed (${cause.status ?? "network"}). Refresh before another mutation.`,
        );
        // Even a lost response may have committed. Do not resubmit with stale state.
        setUncertain(true);
        setToken(null);
      } else {
        setError("Operation could not be confirmed. Refresh before another mutation.");
        setUncertain(true);
        setToken(null);
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const target = revision
    ? { revisionId: revision.id, expectedVersion: revision.lockVersion }
    : null;
  const tr = snapshot?.translations[0];
  const state = revision?.state;
  function addBlock() {
    if (disabled || state !== "DRAFT") return;
    try {
      const existing = JSON.parse(blocks) as unknown;
      if (!Array.isArray(existing) || existing.length >= 100) throw new Error("Invalid blocks");
      setBlocks(
        JSON.stringify(
          [
            ...existing,
            {
              sourceBlockId: crypto.randomUUID(),
              position: existing.length,
              ...createDefaultPageBlock(blockType),
              isEnabled: true,
              translations: [],
            },
          ],
          null,
          2,
        ),
      );
      setError("");
    } catch {
      setError("Correct the blocks JSON before adding a block (maximum 100).");
    }
  }
  function edit(
    action: "SUBMIT_FOR_REVIEW" | "APPROVE" | "REQUEST_CHANGES" | "WITHDRAW_REVIEW" | "REOPEN",
  ) {
    if (!target || dirty) return;
    void run(() =>
      api.transitionRevision(id, {
        ...target,
        action,
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    );
  }
  const ready = !disabled && !dirty;
  const requireNote = note.trim().length > 0 && note.trim().length <= 400;
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Publishing workflow</h1>
          <p className="text-sm text-muted-foreground">
            Public page: {data.history.pageStatus} · Working revision:{" "}
            {revision
              ? `#${revision.number} · ${revision.state} · v${revision.lockVersion}`
              : "None"}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              if (!dirty || window.confirm("Discard unsaved revision changes?")) close();
            }}
          >
            Back to pages
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              if (!dirty || window.confirm("Discard local edits and refresh?"))
                void run(async () => {}, true, true);
            }}
          >
            Refresh
          </Button>
        </div>
      </header>
      <p className="rounded-md border p-3 text-sm">
        Revision content is separate from the live page. Use this workspace for workflow-managed
        pages; legacy edits may invalidate a working revision. Save changes before review, preview
        or publishing.
      </p>
      {error && (
        <p role="alert" className="rounded border p-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {busy && <p role="status">Working…</p>}
      {!revision && (
        <Button disabled={disabled} onClick={() => void run(() => api.createRevision(id))}>
          Create working draft
        </Button>
      )}
      {revision && snapshot && target && (
        <>
          <fieldset
            disabled={disabled || state !== "DRAFT"}
            className="space-y-4 rounded-lg border p-4"
          >
            <legend className="px-1 font-semibold">
              Revision content {dirty ? "· Unsaved changes" : ""}
            </legend>
            <CorporateImport
              scope={scope}
              disabled={disabled || dirty || state !== "DRAFT"}
              onImport={(selection) => {
                if (target && !dirty && state === "DRAFT" && !disabled)
                  void run(() => api.importCorporateRevision(id, { ...target, ...selection }));
              }}
            />
            <PageFields
              label="English"
              value={snapshot.page}
              change={(page) => changeSnapshot({ ...snapshot, page })}
            />
            {tr ? (
              <>
                <PageFields
                  label="Türkçe"
                  value={{
                    title: tr.title,
                    slug: tr.slug,
                    body: tr.body,
                    seoTitle: tr.seoTitle,
                    seoDescription: tr.seoDescription,
                  }}
                  change={(page) =>
                    changeSnapshot({ ...snapshot, translations: [{ ...page, locale: "tr" }] })
                  }
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => changeSnapshot({ ...snapshot, translations: [] })}
                >
                  Remove Turkish translation
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  changeSnapshot({ ...snapshot, translations: [{ ...blankPage, locale: "tr" }] })
                }
              >
                Add Turkish translation
              </Button>
            )}
            <PageMediaFields
              value={media}
              onChange={(next) => {
                setMedia(next);
              }}
              disabled={disabled || state !== "DRAFT"}
            />
            <section className="space-y-2">
              <h2 className="font-medium">Blocks (structured JSON)</h2>
              <p className="text-xs text-muted-foreground">
                Edit data, isEnabled, translations and array order. Existing block UUIDs must remain
                stable. New blocks get a fresh UUID; Turkish translations use locale tr and the same
                block schema. Media references are derived from content on save.
              </p>
              <div className="flex gap-2">
                <select
                  className={field}
                  aria-label="New block type"
                  value={blockType}
                  onChange={(e) => setBlockType(pageBlockTypeSchema.parse(e.target.value))}
                >
                  {pageBlockTypeSchema.options.map((type) => (
                    <option key={type}>{type}</option>
                  ))}
                </select>
                <Button type="button" variant="outline" onClick={addBlock}>
                  Add block
                </Button>
              </div>
              <label className="block text-sm">
                Revision blocks JSON
                <textarea
                  className={`${field} font-mono`}
                  rows={14}
                  spellCheck={false}
                  value={blocks}
                  onChange={(e) => {
                    setBlocks(e.target.value);
                  }}
                />
              </label>
            </section>
            <Button
              type="button"
              disabled={!dirty || disabled || state !== "DRAFT"}
              onClick={() => {
                try {
                  const prepared = prepareRevisionSnapshot(id, snapshot, blocks, media);
                  void run(() => api.replaceRevision(id, { ...target, snapshot: prepared }));
                } catch {
                  setError(
                    "Snapshot is invalid. Check page fields, translations, block JSON, unique UUIDs, media and size limits.",
                  );
                }
              }}
            >
              Save revision
            </Button>
          </fieldset>
          <section className="space-y-3 rounded-lg border p-4">
            <h2 className="font-semibold">Editorial actions</h2>
            <label className="block text-sm">
              Action note (required for request changes, archive, restore and unpublish)
              <textarea
                className={field}
                maxLength={400}
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                disabled={busy}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              {state === "DRAFT" && (
                <>
                  <Button disabled={!ready} onClick={() => edit("SUBMIT_FOR_REVIEW")}>
                    Submit for review
                  </Button>
                  <Button
                    variant="outline"
                    disabled={!ready || !requireNote}
                    onClick={() => {
                      if (window.confirm("Archive this draft? Its history will be retained."))
                        void run(() => api.archiveRevision(id, { ...target, note }));
                    }}
                  >
                    Archive draft
                  </Button>
                </>
              )}
              {state === "IN_REVIEW" && (
                <>
                  <Button disabled={!ready} onClick={() => edit("APPROVE")}>
                    Approve
                  </Button>
                  <Button
                    variant="outline"
                    disabled={!ready || !requireNote}
                    onClick={() => edit("REQUEST_CHANGES")}
                  >
                    Request changes
                  </Button>
                  <Button
                    variant="outline"
                    disabled={!ready}
                    onClick={() => edit("WITHDRAW_REVIEW")}
                  >
                    Withdraw review
                  </Button>
                </>
              )}
              {state === "APPROVED" && (
                <>
                  <Button
                    disabled={!ready}
                    onClick={() => {
                      if (window.confirm("Publish this approved revision in both languages?"))
                        void run(() => api.publishRevision(id, target));
                    }}
                  >
                    Publish now
                  </Button>
                  <Button variant="outline" disabled={!ready} onClick={() => edit("REOPEN")}>
                    Reopen draft
                  </Button>
                </>
              )}
              {state === "SCHEDULED" && (
                <Button
                  variant="outline"
                  disabled={!ready}
                  onClick={() => {
                    if (window.confirm("Cancel this publication schedule?"))
                      void run(() => api.cancelRevisionSchedule(id, target));
                  }}
                >
                  Cancel schedule
                </Button>
              )}
            </div>
          </section>
          {(state === "APPROVED" || state === "SCHEDULED") && (
            <section className="space-y-3 rounded-lg border p-4">
              <h2 className="font-semibold">Scheduled publication</h2>
              {revision.scheduledAt && (
                <p className="text-sm">Scheduled UTC: {revision.scheduledAt}</p>
              )}
              {data.execution && (
                <dl className="text-sm">
                  <dt>Dispatch</dt>
                  <dd>
                    {data.execution.dispatchStatus} · {data.execution.dispatchAttempts} attempts ·{" "}
                    {data.execution.dispatchFailures} failures
                  </dd>
                  <dt>Execution</dt>
                  <dd>
                    {data.execution.executionAttempts}/3 ·{" "}
                    {data.execution.executionBlockedAt ? "Blocked" : "Waiting / running"}
                  </dd>
                  <dt>Last error</dt>
                  <dd>
                    {data.execution.executionErrorCode ??
                      data.execution.dispatchErrorCode ??
                      "None"}
                  </dd>
                </dl>
              )}
              {(state === "APPROVED" || !!data.execution?.executionBlockedAt) && (
                <>
                  <label className="block text-sm">
                    Scheduled time (ISO 8601 with timezone)
                    <input
                      className={field}
                      placeholder="2026-12-16T14:00:00+03:00"
                      value={scheduledAt}
                      onChange={(e) => setScheduledAt(e.target.value)}
                      disabled={disabled}
                    />
                  </label>
                  <Button
                    disabled={!ready || !scheduledAt}
                    onClick={() => {
                      try {
                        const at = scheduleUtc(scheduledAt);
                        if (window.confirm(`Schedule publication at ${at}?`))
                          void run(() =>
                            state === "APPROVED"
                              ? api.scheduleRevision(id, { ...target, scheduledAt: at })
                              : api.retryRevisionSchedule(id, { ...target, scheduledAt: at }),
                          );
                      } catch {
                        setError(
                          "Enter a valid future time with an explicit UTC offset, within 365 days.",
                        );
                      }
                    }}
                  >
                    {state === "APPROVED" ? "Schedule publication" : "Retry schedule"}
                  </Button>
                </>
              )}
            </section>
          )}
          <section className="space-y-3 rounded-lg border p-4">
            <h2 className="font-semibold">Secure preview</h2>
            <p className="text-sm">
              Open /en/preview/draft or /tr/preview/draft on the public site. Paste the token there;
              never put it in a URL.
            </p>
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Preview locale"
                value={locale}
                onChange={(e) => setLocale(e.target.value === "tr" ? "tr" : "en")}
                disabled={disabled}
              >
                <option value="en">English</option>
                <option value="tr">Türkçe</option>
              </select>
              <Button
                disabled={!ready || !!token}
                onClick={() =>
                  void run(async () => {
                    const result = await api.issueRevisionPreview(id, {
                      ...target,
                      locale,
                      ttlSeconds: 900,
                    });
                    if (active(scope)) setToken(result.data);
                  }, false)
                }
              >
                Create preview token
              </Button>
            </div>
            {token && (
              <>
                <label className="block text-sm">
                  Preview token ({token.locale}, expires {token.expiresAt})
                  <input
                    className={field}
                    type="password"
                    readOnly
                    value={token.token}
                    autoComplete="off"
                  />
                </label>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    disabled={disabled}
                    onClick={() => {
                      void navigator.clipboard
                        .writeText(token.token)
                        .catch(() => setError("Clipboard unavailable. Select the token manually."));
                    }}
                  >
                    Copy token
                  </Button>
                  <Button
                    variant="outline"
                    disabled={disabled}
                    onClick={() =>
                      void run(async () => {
                        await api.revokeRevisionPreview(id, token.id);
                        if (active(scope)) setToken(null);
                      }, false)
                    }
                  >
                    Revoke token
                  </Button>
                </div>
              </>
            )}
          </section>
        </>
      )}
      {!revision && (
        <section className="space-y-2 rounded-lg border p-4">
          <h2 className="font-semibold">Published content</h2>
          <label className="block text-sm">
            Action note
            <textarea
              className={field}
              rows={2}
              maxLength={400}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          {data.latest && data.history.pageStatus === "PUBLISHED" && (
            <Button
              disabled={!ready || !requireNote}
              variant="outline"
              onClick={() => {
                const latest = data.latest;
                if (latest && window.confirm("Remove both public languages from the site?"))
                  void run(() =>
                    api.unpublishRevision(id, {
                      revisionId: latest.id,
                      expectedVersion: latest.lockVersion,
                      note,
                    }),
                  );
              }}
            >
              Unpublish
            </Button>
          )}
        </section>
      )}
      <section className="space-y-3 rounded-lg border p-4">
        <h2 className="font-semibold">Revision history</h2>
        {history.items.length === 0 && <p>No revisions.</p>}
        {history.items.map((row) => (
          <div
            key={row.id}
            className="flex flex-wrap items-center justify-between gap-2 border-b pb-2"
          >
            <div>
              <p className="font-medium">
                #{row.number} ·{" "}
                {row.legacyBaseline ? "IMPORTED BASELINE" : row.archivedAt ? "ARCHIVED" : row.state}
              </p>
              <p className="text-xs text-muted-foreground">
                Version {row.lockVersion} · {row.publishedAt ?? row.createdAt}
              </p>
            </div>
            {!revision && row.state === "PUBLISHED" && !row.legacyBaseline && (
              <Button
                variant="outline"
                disabled={!ready || !requireNote}
                onClick={() => {
                  if (window.confirm(`Restore revision ${row.number} as a new draft?`))
                    void run(() => api.restoreRevision(id, { sourceRevisionId: row.id, note }));
                }}
              >
                Restore as draft
              </Button>
            )}
          </div>
        ))}
        {history.nextBeforeNumber !== null && (
          <Button
            variant="outline"
            disabled={disabled}
            onClick={() => {
              const before = history.nextBeforeNumber;
              if (before !== null)
                void run(async () => {
                  const next = await api.getRevisionHistory(id, before);
                  if (active(scope))
                    setHistory({ ...next.data, items: [...history.items, ...next.data.items] });
                }, false);
            }}
          >
            Load older revisions
          </Button>
        )}
      </section>
      {blocker.state === "blocked" && (
        <section
          role="alertdialog"
          aria-label="Unsaved revision changes"
          className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-lg space-y-3 rounded-lg border bg-background p-4 shadow-lg"
        >
          <p>{busy ? "A request is in progress." : "Discard unsaved revision changes?"}</p>
          <Button onClick={() => blocker.reset()}>Stay</Button>
          <Button variant="outline" disabled={busy} onClick={() => blocker.proceed()}>
            Discard and leave
          </Button>
        </section>
      )}
    </div>
  );
}
export function PublishingWorkspace({
  scope,
  id,
  close,
}: {
  scope: string;
  id: string;
  close: () => void;
}) {
  const query = useQuery({
    queryKey: api.revisionKeys.workspace(scope, id),
    queryFn: ({ signal }) => load(id, signal),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: "always",
  });
  if (query.isError || !query.data)
    return (
      <div className="space-y-3">
        <Button variant="outline" onClick={close}>
          Back to pages
        </Button>
        {query.isError ? (
          <>
            <p role="alert">Unable to load publishing workspace. Refresh and try again.</p>
            <Button
              onClick={() => {
                void query.refetch();
              }}
            >
              Retry
            </Button>
          </>
        ) : (
          <p role="status">Loading publishing workspace…</p>
        )}
      </div>
    );
  return (
    <Workspace
      key={`${scope}:${id}:${query.dataUpdatedAt}`}
      scope={scope}
      id={id}
      data={query.data}
      refresh={() => query.refetch({ throwOnError: true })}
      close={close}
    />
  );
}
