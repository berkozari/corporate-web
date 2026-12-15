import { PublishingWorkspace } from "./PublishingWorkspace";
import { PublicationReadiness } from "./PublicationReadiness";
import {
  getPublicationReadiness,
  publicationReadinessKey,
} from "../services/publication-readiness.api";
import { PageTranslationManager } from "./PageTranslationManager";
import { PageBuilder } from "./PageBuilder";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { useForm, useWatch } from "react-hook-form";
import { useBlocker } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { pageSlugSchema, slugifyPageTitle, type PageMediaData } from "@corporate-web/contracts";
import { Button } from "@/components/ui/button";
import { authStore } from "@/stores/auth.store";
import { ApiError } from "@/services/api/api-error";
import { PageMediaFields } from "./PageMediaFields";
import { getPage, pageKeys, publishPage, unpublishPage } from "../services/pages.api";
import { getPageMedia, updatePageMedia } from "../services/page-media.api";
import { checkPageSlug, createPage, updatePage, updatePageSeo } from "../services/page-editor.api";
import {
  editorValues,
  emptyMedia,
  isEditorDirty,
  planEditorSave,
  saveEditor,
  type EditorValues,
  type SavedPage,
  type SaveStage,
} from "../utils/page-editor";

const inputClass =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:opacity-60";
const active = (scope: string) =>
  authStore.getState().session?.scopeId === scope &&
  authStore.getState().session?.user.role === "ADMIN";
const stageLabel: Record<SaveStage, string> = {
  create: "Create page",
  content: "Save content",
  seo: "Save SEO metadata",
  media: "Save images",
};
function errorMessage(error: unknown) {
  if (
    error instanceof ApiError &&
    error.status === 409 &&
    "code" in error &&
    (error.code === "PAGE_TRANSLATION_NOT_READY" || error.code === "PAGE_BLOCK_NOT_READY")
  ) {
    return "Publication blocked. Review required English and Turkish content and block media in Publication readiness.";
  }

  if (error instanceof ApiError) {
    if (error.status === 409)
      return "Conflict: the slug, publication state or image may have changed. Review the page before retrying.";
    if (error.status === 429)
      return "Request limit reached. Try again after the rate-limit window.";
    if (error.status === 400 || error.status === 422)
      return "The server rejected the submitted values. Review the fields.";
    if (error.status === 413) return "The request is too large. Shorten the page content.";
    if (error.status === 401 || error.status === 403)
      return "Your session or permission no longer allows this operation.";
  }
  return "The operation could not be confirmed. Review the saved page before retrying.";
}
function definiteCreateRejection(error: unknown) {
  return (
    error instanceof ApiError &&
    error.status !== undefined &&
    typeof error.status === "number" &&
    [400, 401, 403, 404, 409, 413, 415, 422, 429].includes(error.status)
  );
}
function EditorForm({
  scope,
  initial,
  openPublishing,
  close,
}: {
  scope: string;
  initial: SavedPage | null;
  openPublishing: (pageId: string) => void;
  close: () => void;
}) {
  const client = useQueryClient();
  const [saved, setSaved] = useState(initial);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [translationsOpen, setTranslationsOpen] = useState(false);
  const [builderEditing, setBuilderEditing] = useState(false);
  const [media, setMedia] = useState<PageMediaData>(initial?.media ?? { ...emptyMedia });
  const [autoSlug, setAutoSlug] = useState(!initial);
  const [busy, setBusy] = useState(false);
  const [uncertainCreate, setUncertainCreate] = useState(false);
  const [needsReview, setNeedsReview] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [stage, setStage] = useState<SaveStage | null>(null);
  const lock = useRef(false);
  const {
    register,
    handleSubmit,
    control,
    reset,
    setValue,
    clearErrors,
    setError: setFieldError,
    formState: { errors },
  } = useForm<EditorValues>({ defaultValues: editorValues(initial) });
  const [title, slug, body, seoTitle, seoDescription] = useWatch({
    control,
    name: ["title", "slug", "body", "seoTitle", "seoDescription"],
  });
  const values = { title, slug, body, seoTitle, seoDescription };
  const dirty = isEditorDirty(saved, values, media);
  const published = saved?.page.status === "PUBLISHED";
  const disabled = busy || published || uncertainCreate || needsReview;
  const blocker = useBlocker(
    () => active(scope) && (dirty || busy || uncertainCreate || builderEditing),
  );
  useEffect(() => {
    if (!dirty && !busy && !uncertainCreate && !builderEditing) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty, busy, uncertainCreate, builderEditing]);
  const id = saved?.page.id;

  const [readinessOpen, setReadinessOpen] = useState(false);

  const readinessQuery = useQuery({
    queryKey: [...publicationReadinessKey(scope, id ?? null), saved?.page.updatedAt ?? null],
    queryFn: async ({ signal }) => {
      if (!id) throw new Error("Missing page identity");

      return (await getPublicationReadiness(id, signal)).data;
    },
    enabled: readinessOpen && !!id && !dirty && !busy && !builderOpen && !translationsOpen,
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const readinessBlocksPublish =
    readinessOpen &&
    saved?.page.status === "DRAFT" &&
    (readinessQuery.isFetching || !readinessQuery.isSuccess || !readinessQuery.data?.canPublish);

  const slugQuery = useQuery({
    queryKey: [...pageKeys.root(scope), "slug-availability", slug, id ?? null],
    queryFn: ({ signal }) => checkPageSlug({ slug, ...(id ? { excludePageId: id } : {}) }, signal),
    enabled: false,
    retry: false,
    gcTime: 0,
  });
  const availability = slugQuery.data?.data;
  const sync = (next: SavedPage) => {
    setSaved(next);
    setMedia(next.media);
    reset(editorValues(next));
    setAutoSlug(false);
  };
  async function invalidate() {
    if (active(scope))
      await client.invalidateQueries({ queryKey: pageKeys.root(scope), refetchType: "none" });
  }
  async function save(data: EditorValues) {
    clearErrors();
    setError("");
    setMessage("");
    let plan: ReturnType<typeof planEditorSave>;
    try {
      plan = planEditorSave(saved, data, media);
    } catch (cause) {
      if (cause instanceof z.ZodError) {
        const fields = ["title", "slug", "body", "seoTitle", "seoDescription"] as const;
        for (const issue of cause.issues) {
          const field = fields.find((name) => name === issue.path?.[0]);
          if (field)
            setFieldError(field, {
              type: "validation",
              message: "Invalid value. Review the field.",
            });
        }
      }
      setError("Validation failed. Review the title, slug, content, SEO text and images.");
      return;
    }
    const progress: { stage: SaveStage | null; saved: SavedPage | null } = { stage: null, saved };
    try {
      const result = await saveEditor(
        saved,
        plan,
        { create: createPage, update: updatePage, seo: updatePageSeo, media: updatePageMedia },
        () => active(scope),
        (next) => {
          progress.stage = next;
          setStage(next);
        },
        (next) => {
          progress.saved = next;
          setSaved(next);
          setAutoSlug(false);
        },
      );
      if (active(scope)) {
        sync(result);
        setMessage("Draft saved.");
      }
    } catch (cause) {
      if (active(scope)) {
        if (!progress.saved && progress.stage === "create" && !definiteCreateRejection(cause)) {
          setUncertainCreate(true);
          setError(
            "Creation could not be confirmed. Return to the list and search by slug before creating another page. Your current form has not been submitted again.",
          );
        } else {
          if (!definiteCreateRejection(cause)) setNeedsReview(true);
          const label = progress.stage ? stageLabel[progress.stage] : "Save";
          setError(
            `${label} failed. ${progress.saved ? "A saved page exists; previously confirmed steps were retained. " : ""}${errorMessage(cause)}`,
          );
        }
      }
    } finally {
      await invalidate();
      setStage(null);
    }
  }
  async function runSave(data: EditorValues) {
    try {
      await save(data);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || disabled || !active(scope)) return;
    lock.current = true;
    // Collect values before disabling the fields; never double-submit.
    void handleSubmit(
      (data) => {
        setBusy(true);
        return runSave(data);
      },
      () => {
        lock.current = false;
      },
    )(event);
  }
  async function publication() {
    if (!saved || dirty || lock.current || uncertainCreate || needsReview || !active(scope)) return;
    const wasPublished = saved.page.status === "PUBLISHED";

    if (!wasPublished && readinessBlocksPublish) return;
    if (!window.confirm(wasPublished ? "Unpublish this page?" : "Publish this saved draft?"))
      return;
    lock.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await (wasPublished
        ? unpublishPage(saved.page.id)
        : publishPage(saved.page.id));
      if (active(scope)) {
        sync({ page: response.data, media: saved.media });
        setMessage(wasPublished ? "Page unpublished." : "Page published.");
      }
    } catch (cause) {
      if (active(scope)) {
        setNeedsReview(true);
        setError(
          errorMessage(cause) +
            " Return to the list and reopen the page to confirm publication status.",
        );
      }
    } finally {
      await invalidate();
      lock.current = false;
      setBusy(false);
    }
  }
  function leave() {
    if (lock.current || busy) return;
    if (
      (!dirty && !uncertainCreate) ||
      window.confirm("Discard unsaved changes? Previously saved steps remain in the database.")
    )
      close();
  }
  const fieldError = (name: keyof EditorValues) =>
    errors[name]?.message ? (
      <p role="alert" className="text-sm text-destructive">
        {errors[name]?.message}
      </p>
    ) : null;
  return (
    <div className="space-y-5">
      {translationsOpen && saved ? (
        <PageTranslationManager
          scope={scope}
          pageId={saved.page.id}
          onBack={close}
          onBusyChange={setBusy}
          onEditingChange={setBuilderEditing}
        />
      ) : builderOpen && saved ? (
        <PageBuilder
          scope={scope}
          pageId={saved.page.id}
          onBack={close}
          onBusyChange={setBusy}
          onEditingChange={setBuilderEditing}
        />
      ) : (
        <>
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold">{saved ? "Edit page" : "Create page"}</h1>
              <p className="text-sm text-muted-foreground">
                {saved?.page.status ?? "New draft"}
                {dirty ? " · Unsaved changes" : ""}
              </p>
            </div>
            <Button variant="outline" disabled={busy} onClick={leave}>
              Back to pages
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!saved || busy || dirty || uncertainCreate || needsReview}
              onClick={() => {
                if (
                  saved &&
                  !lock.current &&
                  !dirty &&
                  !needsReview &&
                  !uncertainCreate &&
                  active(scope)
                )
                  setBuilderOpen(true);
              }}
            >
              Open page builder
            </Button>

            <Button
              type="button"
              variant="outline"
              disabled={!saved || busy || dirty || uncertainCreate || needsReview}
              onClick={() => {
                if (
                  saved &&
                  !lock.current &&
                  !dirty &&
                  !needsReview &&
                  !uncertainCreate &&
                  active(scope)
                ) {
                  setTranslationsOpen(true);
                }
              }}
            >
              Manage translations
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!saved || busy || dirty || uncertainCreate || needsReview}
              onClick={() => {
                if (
                  saved &&
                  !lock.current &&
                  !busy &&
                  !dirty &&
                  !uncertainCreate &&
                  !needsReview &&
                  active(scope)
                )
                  openPublishing(saved.page.id);
              }}
            >
              Open publishing workflow
            </Button>
          </header>
          {published && (
            <p className="rounded-md border p-3 text-sm">
              This page is published. Unpublish before editing.
            </p>
          )}
          {message && (
            <p role="status" className="rounded-md border p-3 text-sm">
              {message}
            </p>
          )}
          {needsReview && (
            <p className="text-sm">Return to the list and reopen this page before continuing.</p>
          )}
          {error && (
            <p
              role="alert"
              className="rounded-md border border-destructive p-3 text-sm text-destructive"
            >
              {error}
            </p>
          )}
          <form className="space-y-5" onSubmit={submit} noValidate>
            <fieldset disabled={disabled} className="space-y-3 rounded-lg border p-4">
              <legend className="px-1 font-semibold">General</legend>
              <label className="block text-sm">
                Title
                <input
                  className={inputClass}
                  maxLength={255}
                  {...register("title", {
                    onChange: (event: { target: { value: string } }) => {
                      if (autoSlug)
                        setValue("slug", slugifyPageTitle(event.target.value), {
                          shouldDirty: true,
                        });
                    },
                  })}
                />
              </label>
              {fieldError("title")}
              <label className="block text-sm">
                Slug
                <input
                  className={inputClass}
                  maxLength={150}
                  {...register("slug", { onChange: () => setAutoSlug(false) })}
                />
              </label>
              {fieldError("slug")}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={!title.trim()}
                  onClick={() => {
                    setValue("slug", slugifyPageTitle(title), { shouldDirty: true });
                    setAutoSlug(!saved);
                  }}
                >
                  Generate from title
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!pageSlugSchema.safeParse(slug).success || slugQuery.isFetching}
                  onClick={() => {
                    void slugQuery.refetch();
                  }}
                >
                  Check availability
                </Button>
              </div>
              {slugQuery.isFetching ? (
                <p role="status" className="text-sm">
                  Checking slug...
                </p>
              ) : slugQuery.isError ? (
                <p role="alert" className="text-sm">
                  Slug availability could not be checked.
                </p>
              ) : (
                availability && (
                  <div className="space-y-2 text-sm">
                    <p role="status">
                      {availability.available
                        ? "Slug available (not reserved)."
                        : `Slug unavailable: ${availability.reason}`}
                    </p>
                    {!availability.available && availability.suggestion && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          if (availability.suggestion)
                            setValue("slug", availability.suggestion, { shouldDirty: true });
                          setAutoSlug(false);
                        }}
                      >
                        Use {availability.suggestion}
                      </Button>
                    )}
                  </div>
                )
              )}
              <p className="text-xs text-muted-foreground">
                Changing an existing title never automatically changes its slug.
              </p>
            </fieldset>
            <fieldset disabled={disabled} className="space-y-2 rounded-lg border p-4">
              <legend className="px-1 font-semibold">Content</legend>
              <label className="block text-sm">
                Body
                <textarea
                  className={inputClass}
                  rows={12}
                  maxLength={100000}
                  {...register("body")}
                />
              </label>
              {fieldError("body")}
              <p className="text-xs text-muted-foreground">
                {body.length}/100000 characters · Plain text
              </p>
            </fieldset>
            <fieldset disabled={disabled} className="space-y-3 rounded-lg border p-4">
              <legend className="px-1 font-semibold">SEO metadata</legend>
              <label className="block text-sm">
                SEO title
                <textarea
                  className={inputClass}
                  rows={2}
                  maxLength={255}
                  {...register("seoTitle")}
                />
              </label>
              {fieldError("seoTitle")}
              <p className="text-xs text-muted-foreground">
                {seoTitle.length}/255 · Leave blank for automatic title.
              </p>
              <label className="block text-sm">
                Meta description
                <textarea
                  className={inputClass}
                  rows={3}
                  maxLength={500}
                  {...register("seoDescription")}
                />
              </label>
              {fieldError("seoDescription")}
              <p className="text-xs text-muted-foreground">
                {seoDescription.length}/500 · Leave blank for automatic description.
              </p>
              <section className="space-y-1 rounded-md border p-3 break-words">
                <h2 className="text-xs text-muted-foreground">Search preview (approximate)</h2>
                <p className="text-xs">/{slug || "page"}</p>
                <p className="text-lg font-medium">
                  {seoTitle.trim() || title.trim() || "Page title"}
                </p>
                <p className="text-sm">
                  {seoDescription.trim() ||
                    Array.from(body.replace(/\s+/g, " ").trim()).slice(0, 160).join("") ||
                    "No description"}
                </p>
              </section>
            </fieldset>
            <section className="space-y-3 rounded-lg border p-4">
              <h2 className="font-semibold">Page images</h2>
              <PageMediaFields value={media} onChange={setMedia} disabled={disabled} />
            </section>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={disabled || (!!saved && !dirty)}>
                {busy ? (stage ? `${stageLabel[stage]}...` : "Working...") : "Save draft"}
              </Button>
              {saved && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={
                    busy || dirty || uncertainCreate || needsReview || readinessBlocksPublish
                  }
                  onClick={() => {
                    void publication();
                  }}
                >
                  {published ? "Unpublish" : "Publish"}
                </Button>
              )}
              <Button type="button" variant="outline" disabled={busy} onClick={leave}>
                Cancel
              </Button>
            </div>

            {saved && (
              <PublicationReadiness
                report={readinessQuery.data}
                opened={readinessOpen}
                loading={readinessQuery.isFetching}
                failed={readinessQuery.isError}
                disabled={busy || dirty}
                onCheck={() => {
                  if (busy || dirty || !active(scope)) return;

                  if (readinessOpen) {
                    void readinessQuery.refetch();
                  } else {
                    setReadinessOpen(true);
                  }
                }}
              />
            )}

            <p className="text-xs text-muted-foreground">
              Content, SEO and images are saved separately. Only saved drafts can be published.
            </p>
          </form>
        </>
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
              : "Leave this page and discard unsaved changes? Confirmed saves remain."}
          </p>
          <div className="flex gap-2">
            <Button onClick={() => blocker.reset()}>Stay</Button>
            <Button variant="outline" disabled={busy} onClick={() => blocker.proceed()}>
              Discard and leave
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
export function PageEditor({
  scope,
  id,
  close,
}: {
  scope: string;
  id: string | null;
  close: () => void;
}) {
  const [publishing, setPublishing] = useState<{ scope: string; pageId: string } | null>(null);
  const query = useQuery({
    queryKey: [...pageKeys.root(scope), "editor", id],
    queryFn: async ({ signal }): Promise<SavedPage> => {
      if (!id) throw new Error("Missing page ID");
      const [page, media] = await Promise.all([getPage(id, signal), getPageMedia(id, signal)]);
      return { page: page.data, media: media.data };
    },
    enabled: id !== null,
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (publishing && publishing.scope === scope && (id === null || id === publishing.pageId))
    return (
      <PublishingWorkspace
        key={`${scope}:${publishing.pageId}`}
        scope={scope}
        id={publishing.pageId}
        close={() => {
          setPublishing(null);
          close();
        }}
      />
    );

  if (id === null)
    return (
      <EditorForm
        openPublishing={(pageId) => setPublishing({ scope, pageId })}
        key={`${scope}:new`}
        scope={scope}
        initial={null}
        close={close}
      />
    );
  if (query.isError || !query.data)
    return (
      <div className="space-y-3">
        <Button variant="outline" onClick={close}>
          Back to pages
        </Button>
        {query.isError ? (
          <>
            <p role="alert">Unable to load the page and its images.</p>
            <Button
              onClick={() => {
                void query.refetch();
              }}
            >
              Retry
            </Button>
          </>
        ) : (
          <p role="status">Loading page...</p>
        )}
      </div>
    );
  return (
    <EditorForm
      openPublishing={(pageId) => setPublishing({ scope, pageId })}
      key={`${scope}:${id}`}
      scope={scope}
      initial={query.data}
      close={close}
    />
  );
}
