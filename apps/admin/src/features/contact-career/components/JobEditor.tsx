import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useBlocker } from "react-router-dom";
import {
  jobEmploymentTypeSchema,
  jobWorkplaceTypeSchema,
  isCompleteJobContent,
} from "@corporate-web/contracts";
import { ApiError } from "@/services/api/api-error";
import { Button } from "@/components/ui/button";
import {
  activeScope,
  operationError,
  uncertainOutcome,
} from "@/features/corporate-content/utils/content-editor";
import {
  changeJobStatus,
  deleteJob,
  getJob,
  removeTranslation,
  saveJob,
  saveTranslation,
  type JobContent,
  type JobDetail,
} from "../services/contact-career.api";
import { jobTransitions } from "../utils/workflow";
const fields = [
  ["title", "Title", 255],
  ["slug", "Slug", 160],
  ["department", "Department", 120],
  ["location", "Location", 160],
  ["summary", "Summary", 500],
  ["description", "Description", 20000],
] as const;
function ContentFields({ content }: { content?: JobContent | null }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map(([name, label, max]) => (
        <label key={name} className="flex flex-col gap-1 text-sm">
          {label}
          {name === "summary" || name === "description" ? (
            <textarea
              className="rounded border p-2"
              name={name}
              defaultValue={content?.[name] ?? ""}
              maxLength={max}
              rows={name === "description" ? 6 : 3}
            />
          ) : (
            <input
              className="rounded border p-2"
              name={name}
              defaultValue={content?.[name] ?? ""}
              maxLength={max}
              required
            />
          )}
        </label>
      ))}
    </div>
  );
}
function JobForm({
  scope,
  initial,
  close,
  reload,
  created,
}: {
  scope: string;
  initial: JobDetail | null;
  close: () => void;
  reload: () => void;
  created: (id: string) => void;
}) {
  const [dirty, setDirty] = useState<"en" | "tr" | null>(null);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const [openedAt] = useState(() => Date.now());
  const blocker = useBlocker(
    () => activeScope(scope) && (dirty !== null || busy || blocked || lock.current),
  );
  useEffect(() => {
    if (!dirty && !busy && !blocked) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty, busy, blocked]);
  const editable = !initial || initial.status === "DRAFT";
  const disabled = busy || blocked;
  async function perform(action: () => Promise<unknown>, done: () => void = reload) {
    if (lock.current || disabled || !activeScope(scope)) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
      if (activeScope(scope)) done();
    } catch (cause) {
      if (activeScope(scope)) {
        setError(operationError(cause));
        setBlocked(uncertainOutcome(cause) || (cause instanceof ApiError && cause.status === 409));
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function saveEn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(event.currentTarget));
    void perform(
      async () => {
        const deadline = String(input.applicationDeadline ?? "").trim();
        const result = await saveJob(initial, { ...input, applicationDeadline: deadline || null });
        if (!initial && activeScope(scope)) created(result.id);
      },
      () => {
        if (initial) reload();
      },
    );
  }
  function saveTr(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!initial) return;
    const input = Object.fromEntries(new FormData(event.currentTarget));
    void perform(() => saveTranslation(initial, { ...input, locale: "tr" }));
  }
  const ready =
    initial &&
    isCompleteJobContent(Object.fromEntries(fields.map(([key]) => [key, initial[key]]))) &&
    initial.translation &&
    isCompleteJobContent(
      Object.fromEntries(fields.map(([key]) => [key, initial.translation?.[key]])),
    ) &&
    (!initial.applicationDeadline || Date.parse(initial.applicationDeadline) > openedAt);
  function leave() {
    if (
      !busy &&
      ((!dirty && !blocked) || window.confirm("Discard unsaved changes and return to list?"))
    )
      close();
  }
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" onClick={leave} disabled={busy}>
          Back to jobs
        </Button>
        <h2 className="text-xl font-semibold">
          {initial ? `${initial.status} · Version ${initial.version}` : "New job opening"}
        </h2>
      </div>
      {blocker.state === "blocked" && (
        <div role="alert" className="rounded border p-3">
          Unsaved or unconfirmed changes.{" "}
          <Button type="button" onClick={() => blocker.reset()}>
            Stay
          </Button>{" "}
          <Button type="button" variant="outline" disabled={busy} onClick={() => blocker.proceed()}>
            Leave
          </Button>
        </div>
      )}
      {error && (
        <p role="alert">
          {error}{" "}
          {blocked
            ? " Reload before trying another change. Verify the previous operation first."
            : " Correct the input and retry."}
        </p>
      )}
      {initial && (
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => {
            if (!dirty || window.confirm("Discard unsaved changes?")) reload();
          }}
        >
          Reload detail
        </Button>
      )}
      {initial && <p className="text-sm break-all">Job ID: {initial.id}</p>}
      {!editable && <p>Published, closed and archived content is read-only.</p>}
      <form
        method="post"
        className="space-y-3 rounded border p-4"
        onSubmit={saveEn}
        onChange={() => setDirty("en")}
      >
        <h3 className="font-semibold">English & shared fields</h3>
        <fieldset disabled={!editable || disabled || dirty === "tr"} className="space-y-3">
          <ContentFields content={initial} />
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              Employment type
              <select
                name="employmentType"
                className="rounded border p-2"
                defaultValue={initial?.employmentType ?? "FULL_TIME"}
              >
                {jobEmploymentTypeSchema.options.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              Workplace type
              <select
                name="workplaceType"
                className="rounded border p-2"
                defaultValue={initial?.workplaceType ?? "ON_SITE"}
              >
                {jobWorkplaceTypeSchema.options.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1">
            Application deadline (ISO 8601, UTC, optional)
            <input
              name="applicationDeadline"
              className="rounded border p-2"
              defaultValue={initial?.applicationDeadline ?? ""}
              placeholder="2027-01-31T20:59:59Z"
            />
          </label>
          <Button type="submit">{initial ? "Save English" : "Create draft"}</Button>
        </fieldset>
      </form>
      {initial && (
        <>
          <form
            method="post"
            className="space-y-3 rounded border p-4"
            onSubmit={saveTr}
            onChange={() => setDirty("tr")}
          >
            <h3 className="font-semibold">Turkish translation</h3>
            <fieldset disabled={!editable || disabled || dirty === "en"} className="space-y-3">
              <ContentFields content={initial.translation} />
              <Button type="submit">Save Turkish</Button>
            </fieldset>
          </form>
          <div className="space-y-2 rounded border p-4">
            <p>Publication readiness: {ready ? "Complete" : "Incomplete or expired"}</p>
            <div className="flex flex-wrap gap-2">
              {jobTransitions[initial.status].map((status) => (
                <Button
                  key={status}
                  type="button"
                  variant="outline"
                  disabled={disabled || dirty !== null || (status === "PUBLISHED" && !ready)}
                  onClick={() => {
                    if (window.confirm(`Change status to ${status}?`))
                      void perform(() => changeJobStatus(initial, status));
                  }}
                >
                  {status}
                </Button>
              ))}
              {editable && initial.translation && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={disabled || dirty !== null}
                  onClick={() => {
                    if (window.confirm("Remove Turkish translation?"))
                      void perform(() => removeTranslation(initial));
                  }}
                >
                  Remove translation
                </Button>
              )}
              {editable && (
                <Button
                  type="button"
                  variant="destructive"
                  disabled={disabled || dirty !== null}
                  onClick={() => {
                    if (window.confirm("Delete this draft?"))
                      void perform(() => deleteJob(initial), close);
                  }}
                >
                  Delete draft
                </Button>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
export function JobEditor({
  scope,
  id,
  revision,
  close,
  reload,
  created,
}: {
  scope: string;
  id: string | null;
  revision: number;
  close: () => void;
  reload: () => void;
  created: (id: string) => void;
}) {
  const detail = useQuery({
    queryKey: ["session", scope, "contact-career", "job-openings", id, revision],
    queryFn: ({ signal }) => getJob(id ?? "", signal),
    enabled: id !== null,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (id && detail.isError)
    return (
      <p role="alert">
        Job unavailable. <button onClick={close}>Back</button>
      </p>
    );
  if (id && !detail.data) return <p role="status">Loading job…</p>;
  return (
    <JobForm
      key={`${id ?? "new"}:${revision}`}
      scope={scope}
      initial={detail.data ?? null}
      close={close}
      reload={reload}
      created={created}
    />
  );
}
