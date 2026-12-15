import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useBlocker } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { MediaPicker } from "@/features/media/components/MediaPicker";
import { CoverPreview } from "@/features/corporate-content/components/CoverPreview";
import {
  activeScope,
  operationError,
  uncertainOutcome,
} from "@/features/corporate-content/utils/content-editor";
import { blogForm, blogPatch, blogPayload, sameRelationships } from "../utils/blog-form";
import {
  blogKeys,
  blogLabels,
  getBlogEditor,
  saveBlog,
  saveBlogTranslation,
  deleteBlogTranslation,
  saveBlogMedia,
  saveBlogRelationships,
  deleteBlog,
  emptyRelationships,
  type BlogEditorData,
  type BlogKind,
} from "../services/blog.api";
import { BlogFields } from "./BlogFields";
import { BlogChoicePicker } from "./BlogChoicePicker";
import { BlogPublicationPanel } from "./BlogPublicationPanel";
type Props = { scope: string; kind: BlogKind; id: string | null; close: () => void };
function Editor({
  scope,
  kind,
  close,
  initial,
}: Omit<Props, "id"> & { initial: BlogEditorData | null }) {
  const client = useQueryClient();
  const [saved, setSaved] = useState(initial);
  const [en, setEn] = useState(() => blogForm(initial?.detail));
  const [tr, setTr] = useState(() => blogForm(initial?.translation));
  const [enValid, setEnValid] = useState(true);
  const [trValid, setTrValid] = useState(true);
  const [enVersion, setEnVersion] = useState(0);
  const [trVersion, setTrVersion] = useState(0);
  const [media, setMedia] = useState(initial?.mediaId ?? null);
  const [relationships, setRelationships] = useState(
    initial?.relationships ?? emptyRelationships(),
  );
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const id = saved?.detail.id ?? null;
  const enPatch = blogPatch(kind, en, blogForm(saved?.detail));
  const enDirty = !enValid || Object.keys(enPatch).length > 0;
  const trDirty =
    kind !== "blog-authors" &&
    (!trValid ||
      JSON.stringify(blogPayload(kind, tr, true)) !==
        JSON.stringify(blogPayload(kind, blogForm(saved?.translation), true)));
  const mediaDirty = media !== (saved?.mediaId ?? null);
  const relDirty = !sameRelationships(relationships, saved?.relationships ?? emptyRelationships());
  const dirty = enDirty || trDirty || mediaDirty || relDirty;
  const disabled = busy || uncertain || picker;
  const blocker = useBlocker(
    () => activeScope(scope) && (dirty || busy || lock.current || uncertain || picker),
  );
  useEffect(() => {
    if (!dirty && !busy && !uncertain && !picker) return;
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", unload);
    return () => window.removeEventListener("beforeunload", unload);
  }, [dirty, busy, uncertain, picker]);
  async function perform(action: () => Promise<void>, success: string) {
    if (lock.current || disabled || !activeScope(scope)) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      if (activeScope(scope)) setNotice(success);
    } catch (cause) {
      if (activeScope(scope)) {
        setError(operationError(cause));
        if (uncertainOutcome(cause)) setUncertain(true);
      }
    } finally {
      if (activeScope(scope)) {
        void client.invalidateQueries({ queryKey: blogKeys.root(scope), refetchType: "none" });
        setBusy(false);
      }
      lock.current = false;
    }
  }
  function saveEnglish() {
    if (!enValid || (id && !enDirty)) return;
    void perform(async () => {
      const result = await saveBlog(kind, id, id ? enPatch : blogPayload(kind, en));
      if (!activeScope(scope)) return;
      setSaved((old) => ({
        detail: result,
        translation: old?.translation ?? null,
        mediaId: old?.mediaId ?? null,
        relationships: old?.relationships ?? emptyRelationships(),
      }));
      setEn(blogForm(result));
      setEnVersion((v) => v + 1);
      setEnValid(true);
    }, "English content saved.");
  }
  function saveTurkish() {
    if (!id || kind === "blog-authors" || !trDirty || !trValid) return;
    void perform(async () => {
      const result = await saveBlogTranslation(kind, id, blogPayload(kind, tr, true));
      if (!activeScope(scope)) return;
      setSaved((old) => old && { ...old, translation: result });
      setTr(blogForm(result));
      setTrVersion((v) => v + 1);
      setTrValid(true);
    }, "Turkish translation saved.");
  }
  function removeTurkish() {
    if (
      !id ||
      kind === "blog-authors" ||
      !saved?.translation ||
      trDirty ||
      !window.confirm("Delete saved Turkish translation?")
    )
      return;
    void perform(async () => {
      await deleteBlogTranslation(kind, id);
      if (!activeScope(scope)) return;
      setSaved((old) => old && { ...old, translation: null });
      setTr(blogForm());
      setTrVersion((v) => v + 1);
      setTrValid(true);
    }, "Turkish translation deleted.");
  }
  function saveImage() {
    if (!id || (kind !== "blog-posts" && kind !== "blog-authors") || !mediaDirty) return;
    void perform(async () => {
      const result = await saveBlogMedia(kind, id, media);
      if (!activeScope(scope)) return;
      setSaved((old) => old && { ...old, mediaId: result });
      setMedia(result);
    }, "Image saved.");
  }
  function saveRelations() {
    if (!id || !saved || !relDirty) return;
    void perform(async () => {
      const result = await saveBlogRelationships(id, {
        expected: saved.relationships,
        next: relationships,
      });
      if (!activeScope(scope)) return;
      setSaved((old) => old && { ...old, relationships: result });
      setRelationships(result);
    }, "Relationships saved.");
  }
  function back() {
    if (busy || lock.current || picker) return;
    if (
      (dirty || uncertain) &&
      !window.confirm("Leave and discard unsaved changes? Confirmed saves remain.")
    )
      return;
    close();
  }
  function remove() {
    if (!id || dirty || !window.confirm(`Permanently delete this ${blogLabels[kind].single}?`))
      return;
    void perform(async () => {
      await deleteBlog(kind, id);
      if (activeScope(scope)) close();
    }, "Record deleted.");
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">
          {id ? "Edit" : "New"} {blogLabels[kind].single}
        </h1>
        <Button type="button" variant="outline" disabled={busy || picker} onClick={back}>
          Back to list
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Editorial data only. Saving does not publish content. Each section is saved independently.
      </p>
      {dirty && <p role="status">Unsaved changes</p>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {uncertain && (
        <p role="alert">
          Save outcome is uncertain. Return to the list and reopen the record to verify before
          retrying.
        </p>
      )}
      <section className="space-y-3 rounded-lg border p-4">
        <h2 className="font-semibold">English / shared fields</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveEnglish();
          }}
        >
          <fieldset disabled={disabled} className="space-y-3">
            <BlogFields
              scope={scope}
              kind={kind}
              locale="EN"
              form={en}
              onChange={setEn}
              onValidity={setEnValid}
              disabled={disabled}
              editorVersion={enVersion}
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={!enValid || (id !== null && !enDirty)}>
                {id ? "Save English" : "Create record"}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!enDirty}
                onClick={() => {
                  setEn(blogForm(saved?.detail));
                  setEnValid(true);
                  setEnVersion((v) => v + 1);
                }}
              >
                Reset English
              </Button>
            </div>
          </fieldset>
        </form>
      </section>
      {id && kind !== "blog-authors" && (
        <section className="space-y-3 rounded-lg border p-4">
          <h2 className="font-semibold">Turkish translation</h2>
          <p className="text-sm text-muted-foreground">
            {saved?.translation ? "Translation exists" : "Translation missing"}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveTurkish();
            }}
          >
            <fieldset disabled={disabled} className="space-y-3">
              <BlogFields
                scope={scope}
                kind={kind}
                locale="TR"
                form={tr}
                onChange={setTr}
                onValidity={setTrValid}
                disabled={disabled}
                editorVersion={trVersion}
              />
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={!trValid || !trDirty}>
                  Save Turkish
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!trDirty}
                  onClick={() => {
                    setTr(blogForm(saved?.translation));
                    setTrValid(true);
                    setTrVersion((v) => v + 1);
                  }}
                >
                  Reset Turkish
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={!saved?.translation || trDirty}
                  onClick={removeTurkish}
                >
                  Delete Turkish translation
                </Button>
              </div>
            </fieldset>
          </form>
        </section>
      )}
      {id && (kind === "blog-posts" || kind === "blog-authors") && (
        <section className="space-y-3 rounded-lg border p-4">
          <h2 className="font-semibold">
            {kind === "blog-posts" ? "Cover image" : "Profile photo"}
          </h2>
          {media ? <CoverPreview scope={scope} id={media} /> : <p>No image selected.</p>}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={() => setPicker(true)}
            >
              Choose image
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={disabled || !media}
              onClick={() => setMedia(null)}
            >
              Remove image
            </Button>
            <Button type="button" disabled={disabled || !mediaDirty} onClick={saveImage}>
              Save image
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={disabled || !mediaDirty}
              onClick={() => setMedia(saved?.mediaId ?? null)}
            >
              Reset image
            </Button>
          </div>
        </section>
      )}
      {id && kind === "blog-posts" && (
        <section className="space-y-3 rounded-lg border p-4">
          <h2 className="font-semibold">Categories &amp; tags</h2>
          <BlogChoicePicker
            scope={scope}
            kind="blog-categories"
            label="Categories"
            ids={relationships.categoryIds}
            multiple
            disabled={disabled}
            onChange={(categoryIds) => setRelationships((old) => ({ ...old, categoryIds }))}
          />
          <BlogChoicePicker
            scope={scope}
            kind="blog-tags"
            label="Tags"
            ids={relationships.tagIds}
            multiple
            disabled={disabled}
            onChange={(tagIds) => setRelationships((old) => ({ ...old, tagIds }))}
          />
          <div className="flex gap-2">
            <Button type="button" disabled={disabled || !relDirty} onClick={saveRelations}>
              Save relationships
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={disabled || !relDirty}
              onClick={() => setRelationships(saved?.relationships ?? emptyRelationships())}
            >
              Reset relationships
            </Button>
          </div>
        </section>
      )}
      {id ? (
        <section className="rounded-lg border p-4">
          <Button type="button" variant="destructive" disabled={disabled || dirty} onClick={remove}>
            Delete {blogLabels[kind].single}
          </Button>
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">
          Create the English record before managing its additional sections.
        </p>
      )}
      {id && kind === "blog-posts" && !dirty && !uncertain && (
        <BlogPublicationPanel
          key={id}
          scope={scope}
          id={id}
          disabled={disabled}
          run={(action, success) => {
            void perform(action, success);
          }}
        />
      )}
      {picker && (
        <MediaPicker
          onSelect={(ids) => {
            if (activeScope(scope) && ids[0]) setMedia(ids[0]);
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
    queryKey: blogKeys.editor(scope, kind, id),
    queryFn: ({ signal }) => getBlogEditor(kind, id, signal),
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  if (query.isError)
    return (
      <div role="alert">
        Unable to load blog record. <Button onClick={() => void query.refetch()}>Retry</Button>{" "}
        <Button onClick={close}>Back to list</Button>
      </div>
    );
  if (!query.data || !query.isFetchedAfterMount) return <p role="status">Loading blog record…</p>;
  return <Editor scope={scope} kind={kind} initial={query.data} close={close} />;
}
export function BlogEditor({ scope, kind, id, close }: Props) {
  return id ? (
    <ExistingEditor
      key={`${scope}:${kind}:${id}`}
      scope={scope}
      kind={kind}
      id={id}
      close={close}
    />
  ) : (
    <Editor key={`${scope}:${kind}:new`} scope={scope} kind={kind} initial={null} close={close} />
  );
}
