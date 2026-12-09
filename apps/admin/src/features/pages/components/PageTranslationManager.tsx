import { useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SITE_LOCALE_LABELS, type SiteLocale } from "@corporate-web/contracts";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import { authStore } from "@/stores/auth.store";
import { ApiError } from "@/services/api/api-error";
import { getPage, pageKeys } from "../services/pages.api";
import {
  createTranslation,
  replaceTranslation,
  deleteTranslation,
  listTranslations,
  translationKeys,
} from "../services/translations.api";
import {
  buildTranslationInput,
  changeTranslationTitle,
  isTranslationDirty,
  translationValues,
  type TranslationValues,
} from "../utils/page-translations";

type Props = {
  scope: string;
  pageId: string;
  onBack: () => void;
  onBusyChange: (busy: boolean) => void;
  onEditingChange: (editing: boolean) => void;
};

function active(scope: string): boolean {
  const session = authStore.getState().session;
  return session?.scopeId === scope && session.user.role === "ADMIN";
}

function describeError(cause: unknown): string {
  if (cause instanceof ApiError) {
    if (cause.status === 409) {
      return "Translation, slug or page state conflict.";
    }

    if (cause.status === 401 || cause.status === 403) {
      return "Your session or permissions do not allow this operation.";
    }

    if (cause.status === 429) {
      return "Request limit reached. Try again later.";
    }

    if (cause.status === 400) {
      return "The server rejected the translation content.";
    }
  }

  return "The operation could not be confirmed.";
}

function Manager({ scope, pageId, onBack, onBusyChange, onEditingChange }: Props) {
  const client = useQueryClient();
  const lock = useRef(false);

  const [locale, setLocale] = useState<SiteLocale>("tr");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [needsReview, setNeedsReview] = useState(false);
  const [autoSlug, setAutoSlug] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [values, setValues] = useState<TranslationValues>(translationValues(null));

  const query = useQuery({
    queryKey: translationKeys.list(scope, pageId),
    queryFn: async ({ signal }) => {
      const [page, translations] = await Promise.all([
        getPage(pageId, signal),
        listTranslations(pageId, signal),
      ]);

      return {
        page: page.data,
        translations: translations.data,
      };
    },
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const page = query.data?.page;
  const translation = query.data?.translations.find((row) => row.locale === "tr") ?? null;

  const ready = !query.isError && !query.isFetching && !!page;
  const writable = ready && page?.status === "DRAFT";
  const dirty = isTranslationDirty(translation, values);

  function change(field: keyof TranslationValues, value: string) {
    if (field === "slug") setAutoSlug(false);

    setValues((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  function startEditing() {
    if (!writable || editing || lock.current || needsReview || !active(scope)) return;

    setValues(translationValues(translation));
    setAutoSlug(!translation);
    setMessage("");
    setError("");
    setEditing(true);
    onEditingChange(true);
  }

  function finishEditing() {
    setEditing(false);
    onEditingChange(false);
  }

  async function reload() {
    if (lock.current || editing || !active(scope)) return;

    const result = await query.refetch();

    if (active(scope) && result.isSuccess) {
      setNeedsReview(false);
      setError("");
    }
  }

  async function cancel() {
    if (lock.current) return;

    if ((dirty || needsReview) && !window.confirm("Discard local translation changes?")) return;

    finishEditing();
    setError("");

    if (needsReview && active(scope)) {
      const result = await query.refetch();

      if (active(scope) && result.isSuccess) {
        setNeedsReview(false);
      }
    }
  }

  async function run(action: () => Promise<unknown>, successMessage: string) {
    if (!writable || lock.current || needsReview || !active(scope)) return;

    lock.current = true;
    setBusy(true);
    onBusyChange(true);
    setMessage("");
    setError("");

    try {
      await action();
    } catch (cause) {
      if (active(scope)) {
        setNeedsReview(true);
        setError(`${describeError(cause)} Review saved data before retrying.`);

        await client.invalidateQueries({
          queryKey: pageKeys.root(scope),
          refetchType: "none",
        });
      }

      lock.current = false;
      if (active(scope)) {
        setBusy(false);
        onBusyChange(false);
      }
      return;
    }

    try {
      if (!active(scope)) return;

      finishEditing();
      setMessage(successMessage);

      await client.invalidateQueries({
        queryKey: pageKeys.root(scope),
        refetchType: "none",
      });

      if (active(scope)) {
        await query.refetch();
      }
    } finally {
      lock.current = false;

      if (active(scope)) {
        setBusy(false);
        onBusyChange(false);
      }
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!editing || !writable || lock.current || needsReview) return;

    let input: ReturnType<typeof buildTranslationInput>;

    try {
      input = buildTranslationInput(values);
    } catch {
      setError("Invalid translation. Review the title, slug, body and SEO fields.");
      return;
    }

    void run(
      () =>
        translation
          ? replaceTranslation(pageId, "tr", input)
          : createTranslation(pageId, "tr", input),
      "Translation saved.",
    );
  }

  function remove() {
    if (!translation || editing || !writable || lock.current || needsReview) return;

    if (!window.confirm("Delete the Turkish translation?")) return;

    void run(() => deleteTranslation(pageId, "tr"), "Translation deleted.");
  }

  const fieldClass = "w-full rounded-md border bg-background px-3 py-2 text-sm";

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Manage translations</h1>
          {ready && (
            <p className="text-sm text-muted-foreground">
              {page?.title} · {page?.status}
            </p>
          )}
        </div>
        <Button type="button" variant="outline" disabled={busy || editing} onClick={onBack}>
          Back to pages
        </Button>
      </header>

      {message && <p role="status">{message}</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}

      {query.isFetching ? (
        <p role="status">Loading translations...</p>
      ) : query.isError || !page ? (
        <div className="space-y-3">
          <p role="alert">Unable to load translations.</p>
          <Button
            type="button"
            disabled={busy}
            onClick={() => {
              void reload();
            }}
          >
            Retry
          </Button>
        </div>
      ) : (
        <>
          <nav aria-label="Content language" className="flex flex-wrap gap-2">
            {(["en", "tr"] as const).map((target) => (
              <Button
                key={target}
                type="button"
                variant={locale === target ? "default" : "outline"}
                aria-pressed={locale === target}
                disabled={busy || editing}
                onClick={() => setLocale(target)}
              >
                {SITE_LOCALE_LABELS[target]} ({target.toUpperCase()})
              </Button>
            ))}
          </nav>

          {!writable && (
            <p className="rounded-md border p-3 text-sm">
              This page is published. Unpublish before editing.
            </p>
          )}

          {needsReview && !editing && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                void reload();
              }}
            >
              Reload translations
            </Button>
          )}

          {locale === "en" ? (
            <div className="space-y-3 rounded-lg border p-4">
              <h2 className="font-semibold">Original content</h2>
              <p>{page.title}</p>
              <p className="text-sm">/en/{page.slug}</p>
              <p className="whitespace-pre-wrap">{page.body}</p>
              <p className="text-sm text-muted-foreground">
                Default content is managed in Page Editor.
              </p>
            </div>
          ) : (
            <div className="space-y-4 rounded-lg border p-4">
              <div className="flex flex-wrap justify-between gap-2">
                <h2 className="font-semibold">Turkish translation</h2>
                <span className="text-sm">
                  {translation ? "Translation exists" : "Missing translation"}
                </span>
              </div>

              {editing ? (
                <form className="space-y-4" onSubmit={submit}>
                  <fieldset disabled={busy || !writable || needsReview} className="space-y-4">
                    <label className="block space-y-1">
                      <span>Translation title</span>
                      <input
                        className={fieldClass}
                        value={values.title}
                        maxLength={255}
                        onChange={(event) => {
                          const title = event.target.value;
                          setValues((previous) =>
                            changeTranslationTitle(previous, title, autoSlug),
                          );
                        }}
                      />
                    </label>

                    <label className="block space-y-1">
                      <span>Localized slug</span>
                      <input
                        className={fieldClass}
                        value={values.slug}
                        maxLength={150}
                        onChange={(event) => change("slug", event.target.value)}
                      />
                    </label>

                    <p className="text-xs text-muted-foreground">/tr/{values.slug}</p>

                    <label className="block space-y-1">
                      <span>Translation body</span>
                      <textarea
                        className={fieldClass}
                        value={values.body}
                        rows={6}
                        maxLength={100000}
                        onChange={(event) => change("body", event.target.value)}
                      />
                    </label>

                    <h3 className="font-medium">SEO metadata</h3>

                    <label className="block space-y-1">
                      <span>Translation SEO title</span>
                      <input
                        className={fieldClass}
                        value={values.seoTitle}
                        maxLength={255}
                        onChange={(event) => change("seoTitle", event.target.value)}
                      />
                    </label>

                    <label className="block space-y-1">
                      <span>Translation SEO description</span>
                      <textarea
                        className={fieldClass}
                        value={values.seoDescription}
                        rows={3}
                        maxLength={500}
                        onChange={(event) => change("seoDescription", event.target.value)}
                      />
                    </label>

                    <Button type="submit" disabled={busy || !writable || needsReview || !dirty}>
                      {busy ? "Saving..." : "Save translation"}
                    </Button>
                  </fieldset>

                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      void cancel();
                    }}
                  >
                    Cancel translation edit
                  </Button>
                </form>
              ) : (
                <>
                  {translation && (
                    <div className="space-y-2">
                      <p className="font-medium">{translation.title}</p>
                      <p className="text-sm">/tr/{translation.slug}</p>
                      <p className="whitespace-pre-wrap">{translation.body}</p>
                      <dl className="space-y-1 text-sm">
                        <dt>SEO title</dt>
                        <dd>{translation.seoTitle ?? "Not set"}</dd>
                        <dt>SEO description</dt>
                        <dd>{translation.seoDescription ?? "Not set"}</dd>
                      </dl>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      disabled={!writable || busy || needsReview}
                      onClick={startEditing}
                    >
                      {translation ? "Edit translation" : "Create translation"}
                    </Button>

                    {translation && (
                      <Button
                        type="button"
                        variant="destructive"
                        disabled={!writable || busy || needsReview}
                        onClick={remove}
                      >
                        Delete translation
                      </Button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

export function PageTranslationManager(props: Props) {
  const scope = useAuthStore((state) => state.session?.scopeId);
  const role = useAuthStore((state) => state.session?.user.role);

  return scope === props.scope && role === "ADMIN" ? (
    <Manager key={`${scope}:${props.pageId}`} {...props} />
  ) : null;
}
