import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useBlocker } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { MediaPicker } from "@/features/media/components/MediaPicker";
import {
  activeScope,
  basePayload,
  editorValues,
  fieldLabels,
  fieldsFor,
  operationError,
  patchPayload,
  sameValues,
  textValues,
  translationPayload,
  uncertainOutcome,
} from "../utils/content-editor";
import {
  contentConfig,
  contentKeys,
  createContent,
  deleteContent,
  deleteTranslation,
  getEditor,
  saveCover,
  saveTranslation,
  updateContent,
  type ContentKind,
  type EditorData,
  type TextValues,
} from "../services/content.api";
import { RelationPicker } from "./RelationPicker";
import { CoverPreview } from "./CoverPreview";

const singleLine = new Set([
  "title",
  "slug",
  "name",
  "role",
  "question",
  "authorName",
  "authorRole",
]);
const requiredFields = new Set([
  "title",
  "slug",
  "name",
  "role",
  "question",
  "authorName",
  "answer",
  "quote",
]);
const inputClass = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm";
function TextFields({
  kind,
  locale,
  values,
  onChange,
}: {
  kind: ContentKind;
  locale: "EN" | "TR";
  values: TextValues;
  onChange: (values: TextValues) => void;
}) {
  return (
    <div className="space-y-3">
      {fieldsFor(kind, locale).map((field) => (
        <label key={field} className="block space-y-1 text-sm font-medium">
          <span>
            {locale} {fieldLabels[field]}
          </span>
          {singleLine.has(field) ? (
            <input
              className={inputClass}
              required={requiredFields.has(field)}
              maxLength={field === "slug" ? 150 : field === "authorRole" ? 500 : 255}
              value={values[field] ?? ""}
              onChange={(e) => onChange({ ...values, [field]: e.target.value })}
            />
          ) : (
            <textarea
              className={inputClass}
              required={requiredFields.has(field)}
              rows={field === "summary" ? 3 : 6}
              maxLength={field === "summary" ? 500 : 100000}
              value={values[field] ?? ""}
              onChange={(e) => onChange({ ...values, [field]: e.target.value })}
            />
          )}
        </label>
      ))}
    </div>
  );
}
type Props = { scope: string; kind: ContentKind; id: string | null; close: () => void };
function Editor({
  scope,
  kind,
  close,
  initial,
}: Omit<Props, "id"> & { initial: EditorData | null }) {
  const config = contentConfig[kind];
  const media = config.media;
  const client = useQueryClient();
  const [saved, setSaved] = useState(initial);
  const [en, setEn] = useState(() => editorValues(kind, initial?.detail));
  const [tr, setTr] = useState(() => textValues(kind, initial?.translation, "TR"));
  const [cover, setCover] = useState(initial?.coverMediaId ?? null);
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const lock = useRef(false);
  const enDirty = !sameValues(en, editorValues(kind, saved?.detail));
  const trDirty = !sameValues(tr, textValues(kind, saved?.translation, "TR"));
  const mediaDirty = !!media && cover !== (saved?.coverMediaId ?? null);
  const dirty = enDirty || trDirty || mediaDirty;
  const disabled = busy || uncertain;
  const id = saved?.detail.id;
  const blocker = useBlocker(
    () => activeScope(scope) && (dirty || busy || lock.current || uncertain || picker),
  );
  useEffect(() => {
    if (!dirty && !busy && !uncertain && !picker) return;
    function unload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", unload);
    return () => window.removeEventListener("beforeunload", unload);
  }, [dirty, busy, uncertain, picker]);
  async function perform(action: () => Promise<void>, success: string) {
    if (lock.current || uncertain || !activeScope(scope)) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await action();
      if (activeScope(scope)) setMessage(success);
    } catch (cause) {
      if (activeScope(scope)) {
        setError(operationError(cause));
        if (uncertainOutcome(cause)) setUncertain(true);
      }
    } finally {
      if (activeScope(scope)) {
        void client.invalidateQueries({ queryKey: contentKeys.root(scope), refetchType: "none" });
        setBusy(false);
      }
      lock.current = false;
    }
  }
  function saveEnglish() {
    if (id && !enDirty) return;
    void perform(async () => {
      const previous = editorValues(kind, saved?.detail);
      const data = id ? patchPayload(kind, en, previous) : basePayload(kind, en, false);
      // A representation-only edit (e.g. 01 instead of 1) does not need a PATCH.
      if (id && Object.keys(data).length === 0) {
        setEn(previous);
        return;
      }
      const result = id ? await updateContent(kind, id, data) : await createContent(kind, data);
      if (!activeScope(scope)) return;
      setSaved((old) => ({
        detail: result.data,
        translation: old?.translation ?? null,
        coverMediaId: old?.coverMediaId ?? null,
      }));
      setEn(editorValues(kind, result.data));
    }, "English content saved.");
  }
  function saveTurkish() {
    if (!id || !trDirty) return;
    void perform(async () => {
      const result = await saveTranslation(kind, id, translationPayload(kind, tr));
      if (!activeScope(scope)) return;
      setSaved((old) => old && { ...old, translation: result.data });
      setTr(textValues(kind, result.data, "TR"));
    }, "Turkish translation saved.");
  }
  function removeTurkish() {
    if (
      !id ||
      !saved?.translation ||
      trDirty ||
      !window.confirm("Delete the saved Turkish translation?")
    )
      return;
    void perform(async () => {
      await deleteTranslation(kind, id);
      if (!activeScope(scope)) return;
      setSaved((old) => old && { ...old, translation: null });
      setTr(textValues(kind, null, "TR"));
    }, "Turkish translation deleted.");
  }
  function saveImage() {
    if (!id || !media || !mediaDirty) return;
    void perform(async () => {
      const result = await saveCover(kind, id, cover);
      if (!activeScope(scope)) return;
      setSaved((old) => old && { ...old, coverMediaId: result.data.coverMediaId });
      setCover(result.data.coverMediaId);
    }, media.saved);
  }
  function remove() {
    if (
      !id ||
      dirty ||
      lock.current ||
      !window.confirm(`Permanently delete this ${config.singular}?`)
    )
      return;
    void perform(async () => {
      await deleteContent(kind, id);
      if (activeScope(scope)) close();
    }, "Content deleted.");
  }
  function leave() {
    if (busy || lock.current) return;
    if (
      (!dirty && !uncertain) ||
      window.confirm("Discard unsaved changes? Previously confirmed saves remain.")
    )
      close();
  }
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">
            {id ? `Edit ${config.singular}` : `New ${config.singular}`}
          </h1>
          {id && <p className="text-xs break-all text-muted-foreground">{id}</p>}
        </div>
        <Button type="button" variant="outline" disabled={busy} onClick={leave}>
          Back to list
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Editorial content only. Visibility is not publication. Save each section separately.
      </p>
      {message && (
        <p role="status" className="rounded border p-2 text-sm">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded border border-destructive p-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {uncertain && (
        <p role="alert">
          Further writes are disabled. Return to the list and confirm the saved state before
          retrying.
        </p>
      )}
      <form
        className="space-y-3 rounded-lg border p-4"
        onSubmit={(e) => {
          e.preventDefault();
          saveEnglish();
        }}
      >
        <h2 className="text-lg font-semibold">English content & editorial settings</h2>
        <fieldset disabled={disabled} className="space-y-3">
          <TextFields
            kind={kind}
            locale="EN"
            values={en.text}
            onChange={(text) => setEn((old) => ({ ...old, text }))}
          />
          {config.relation && (
            <RelationPicker
              scope={scope}
              kind={config.relation.kind}
              label={config.relation.label}
              value={en.relationId}
              required={config.relation.required}
              immutable={!!id && config.relation.immutable}
              disabled={disabled}
              onChange={(relationId) => setEn((old) => ({ ...old, relationId }))}
            />
          )}
          <div className="flex flex-wrap items-end gap-4">
            <label className="block text-sm">
              Position
              <input
                className={inputClass}
                type="number"
                min={0}
                max={2147483647}
                step={1}
                required
                value={en.position}
                onChange={(e) => setEn((old) => ({ ...old, position: e.target.value }))}
              />
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={en.isVisible}
                onChange={(e) => setEn((old) => ({ ...old, isVisible: e.target.checked }))}
              />
              Visible
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={en.isFeatured}
                onChange={(e) => setEn((old) => ({ ...old, isFeatured: e.target.checked }))}
              />
              Featured
            </label>
          </div>
          <Button type="submit" disabled={disabled || (!!id && !enDirty)}>
            {id ? "Save English" : `Create ${config.singular}`}
          </Button>
          {enDirty && (
            <span className="ml-2 text-xs text-muted-foreground">Unsaved English changes</span>
          )}
        </fieldset>
      </form>
      {id ? (
        <>
          <form
            className="space-y-3 rounded-lg border p-4"
            onSubmit={(e) => {
              e.preventDefault();
              saveTurkish();
            }}
          >
            <h2 className="text-lg font-semibold">Turkish translation</h2>
            <p className="text-sm text-muted-foreground">
              {saved?.translation ? "Translation exists" : "Missing translation"}
            </p>
            <fieldset disabled={disabled} className="space-y-3">
              <TextFields kind={kind} locale="TR" values={tr} onChange={setTr} />
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={!trDirty || disabled}>
                  Save Turkish
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!trDirty || disabled}
                  onClick={() => setTr(textValues(kind, saved?.translation, "TR"))}
                >
                  Reset Turkish changes
                </Button>
                {saved?.translation && (
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={trDirty || disabled}
                    onClick={removeTurkish}
                  >
                    Delete Turkish translation
                  </Button>
                )}
              </div>
              {trDirty && <p className="text-xs text-muted-foreground">Unsaved Turkish changes</p>}
            </fieldset>
          </form>
          {media && (
            <section className="space-y-3 rounded-lg border p-4">
              <h2 className="text-lg font-semibold">{media.label}</h2>
              {cover ? (
                <CoverPreview key={cover} scope={scope} id={cover} />
              ) : (
                <p className="text-sm text-muted-foreground">{media.empty}</p>
              )}
              {mediaDirty && <p className="text-xs text-muted-foreground">{media.changed}</p>}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={disabled}
                  onClick={() => setPicker(true)}
                >
                  {media.select}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={disabled || !cover}
                  onClick={() => setCover(null)}
                >
                  {media.remove}
                </Button>
                <Button type="button" disabled={disabled || !mediaDirty} onClick={saveImage}>
                  {media.save}
                </Button>
              </div>
            </section>
          )}
          <section className="rounded-lg border p-4">
            <h2 className="mb-2 font-semibold">Delete content</h2>
            <Button
              type="button"
              variant="destructive"
              disabled={disabled || dirty}
              onClick={remove}
            >
              Delete {config.singular}
            </Button>
          </section>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          Create the English record first to manage translation{media ? " and media" : ""}.
        </p>
      )}
      {media && picker && (
        <MediaPicker
          onSelect={(ids) => {
            if (activeScope(scope) && ids[0]) setCover(ids[0]);
          }}
          onClose={() => setPicker(false)}
        />
      )}
      {blocker.state === "blocked" && (
        <section
          role="alertdialog"
          aria-label="Unsaved changes"
          className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-lg space-y-3 rounded-lg border bg-background p-4 shadow-lg"
        >
          <p>
            {busy
              ? "A request is in progress. Stay until it finishes."
              : "Leave and discard unsaved changes? Confirmed saves remain."}
          </p>
          <div className="flex gap-2">
            <Button type="button" onClick={() => blocker.reset()}>
              Stay
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy || picker}
              onClick={() => blocker.proceed()}
            >
              Discard and leave
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
function ExistingEditor({ scope, kind, id, close }: Omit<Props, "id"> & { id: string }) {
  const query = useQuery({
    queryKey: contentKeys.editor(scope, kind, id),
    queryFn: ({ signal }) => getEditor(kind, id, signal),
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnReconnect: false,
    retry: false,
  });
  // Wait for a fresh read instead of initializing the form from stale cached data.
  if (query.isError && !query.data)
    return (
      <div role="alert">
        Unable to load content. <Button onClick={() => void query.refetch()}>Retry</Button>{" "}
        <Button onClick={close}>Back to list</Button>
      </div>
    );
  if (!query.data || !query.isFetchedAfterMount) return <p role="status">Loading content...</p>;
  if (query.isError)
    return (
      <div role="alert">
        Unable to refresh content. <Button onClick={() => void query.refetch()}>Retry</Button>{" "}
        <Button onClick={close}>Back to list</Button>
      </div>
    );
  return <Editor scope={scope} kind={kind} close={close} initial={query.data} />;
}
export function ContentEditor({ scope, kind, id, close }: Props) {
  return id ? (
    <ExistingEditor
      key={`${scope}:${kind}:${id}`}
      scope={scope}
      kind={kind}
      id={id}
      close={close}
    />
  ) : (
    <Editor key={`${scope}:${kind}:new`} scope={scope} kind={kind} close={close} initial={null} />
  );
}
