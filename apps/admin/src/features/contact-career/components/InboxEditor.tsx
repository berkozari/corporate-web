import { useEffect, useRef, useState } from "react";
import { useBlocker } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { activeScope, operationError } from "@/features/corporate-content/utils/content-editor";
import {
  addNote,
  changeInboxStatus,
  downloadCv,
  getEvents,
  getInbox,
  getNotes,
  type InboxKind,
  type InboxDetail,
} from "../services/contact-career.api";
import { applicationTransitions, contactTransitions } from "../utils/workflow";
import { Pager, SelectField } from "./ManagementControls";

function InboxDetailView({
  scope,
  kind,
  data,
  revision,
  reload,
  close,
}: {
  scope: string;
  kind: InboxKind;
  data: InboxDetail;
  revision: number;
  reload: () => void;
  close: () => void;
}) {
  const [note, setNote] = useState("");
  const [status, setStatus] = useState("");
  const [notePage, setNotePage] = useState(1);
  const [eventPage, setEventPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState(false);
  const lock = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const blocker = useBlocker(
    () => activeScope(scope) && (busy || blocked || lock.current || note.trim().length > 0),
  );
  useEffect(() => {
    if (!busy && !blocked && !note.trim()) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [busy, blocked, note]);
  useEffect(() => () => controller.current?.abort(), []);
  const key = ["session", scope, "contact-career", kind, data.id, revision];
  const notes = useQuery({
    queryKey: [...key, "notes", notePage],
    queryFn: ({ signal }) => getNotes(kind, data.id, notePage, signal),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const events = useQuery({
    queryKey: [...key, "events", eventPage],
    queryFn: ({ signal }) => getEvents(kind, data.id, eventPage, signal),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const transitions =
    "subject" in data ? contactTransitions[data.status] : applicationTransitions[data.status];
  async function perform(action: () => Promise<unknown>, refresh = true) {
    if (lock.current || blocked || !activeScope(scope)) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
      if (activeScope(scope) && refresh) reload();
    } catch (cause) {
      if (activeScope(scope)) {
        setError(operationError(cause));
        if (refresh) setBlocked(true);
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="space-y-4 rounded border p-4">
      <Button
        type="button"
        variant="outline"
        disabled={busy}
        onClick={() => {
          if (
            (!note.trim() && !blocked) ||
            window.confirm("Discard unsaved or unconfirmed changes?")
          )
            close();
        }}
      >
        Back to list
      </Button>
      {blocker.state === "blocked" && (
        <div role="alert">
          Unsaved or unconfirmed changes.{" "}
          <Button type="button" onClick={() => blocker.reset()}>
            Stay
          </Button>{" "}
          <Button type="button" variant="outline" disabled={busy} onClick={() => blocker.proceed()}>
            Leave
          </Button>
        </div>
      )}
      <h2 className="text-xl font-semibold">
        {"subject" in data ? data.subject : "Application detail"}
      </h2>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt>Name</dt>
          <dd>{data.fullName}</dd>
        </div>
        <div>
          <dt>Email</dt>
          <dd>{data.email}</dd>
        </div>
        <div>
          <dt>Phone</dt>
          <dd>{data.phone ?? "—"}</dd>
        </div>
        <div>
          <dt>Locale / version</dt>
          <dd>
            {data.locale} / {data.version}
          </dd>
        </div>
        <div>
          <dt>Privacy notice</dt>
          <dd>
            {data.privacyNoticeVersion} · {data.privacyAcknowledgedAt}
          </dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>{data.status}</dd>
        </div>
        {"jobId" in data && (
          <div>
            <dt>Job ID</dt>
            <dd>{data.jobId}</dd>
          </div>
        )}
      </dl>
      <p className="rounded border p-3 break-words whitespace-pre-wrap">
        {"message" in data ? data.message : data.coverLetter}
      </p>
      {"document" in data && (
        <div className="space-y-2 rounded border p-3">
          <p>
            CV: {data.document?.status ?? "Missing"}{" "}
            {data.document ? `· ${data.document.sizeBytes} bytes` : ""}
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={
              busy || blocked || data.document?.status !== "CLEAN" || !data.document.scannedAt
            }
            onClick={() => {
              void perform(async () => {
                const abort = new AbortController();
                controller.current = abort;
                await downloadCv(data.id, scope, abort.signal);
              }, false);
            }}
          >
            Download CV
          </Button>
        </div>
      )}
      {error && (
        <p role="alert">
          {error}{" "}
          {blocked ? "Reload before another change; the previous result may be uncertain." : ""}
        </p>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <SelectField
          label="Next status"
          name="status"
          options={transitions}
          value={status}
          onChange={setStatus}
          disabled={busy || blocked}
        />
        <Button
          type="button"
          disabled={!status || busy || blocked || !!note.trim()}
          onClick={() => void perform(() => changeInboxStatus(kind, data.id, data.version, status))}
        >
          Update status
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => {
            if (!note.trim() || window.confirm("Discard unsaved note?")) reload();
          }}
        >
          Reload detail
        </Button>
      </div>
      <section className="space-y-2">
        <h3 className="font-semibold">Internal notes</h3>
        {notes.isError ? (
          <p role="alert">Notes unavailable.</p>
        ) : notes.isPending ? (
          <p>Loading notes…</p>
        ) : (
          <>
            <ul className="space-y-2">
              {notes.data.data.map((item) => (
                <li className="rounded border p-2" key={item.id}>
                  <p className="break-words whitespace-pre-wrap">{item.body}</p>
                  <small>
                    {item.createdAt} · {item.authorId ?? "Deleted staff account"}
                  </small>
                </li>
              ))}
            </ul>
            <Pager pagination={notes.data.meta.pagination} onPage={setNotePage} disabled={busy} />
          </>
        )}
        <form
          method="post"
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            void perform(() => addNote(kind, data.id, note));
          }}
        >
          <label className="block">
            Add internal note
            <textarea
              className="block w-full rounded border p-2"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={2000}
              required
              disabled={busy || blocked}
            />
          </label>
          <Button type="submit" disabled={busy || blocked || !note.trim()}>
            Add note
          </Button>
        </form>
      </section>
      <section className="space-y-2">
        <h3 className="font-semibold">Status history</h3>
        {events.isError ? (
          <p role="alert">History unavailable.</p>
        ) : events.isPending ? (
          <p>Loading history…</p>
        ) : (
          <>
            <ul>
              {events.data.data.map((item) => (
                <li key={item.id}>
                  v{item.version}: {item.fromStatus} → {item.toStatus} · {item.createdAt} ·{" "}
                  {item.actorId ?? "Deleted staff account"}
                </li>
              ))}
            </ul>
            <Pager pagination={events.data.meta.pagination} onPage={setEventPage} disabled={busy} />
          </>
        )}
      </section>
    </section>
  );
}
export function InboxEditor({
  scope,
  kind,
  id,
  revision,
  reload,
  close,
}: {
  scope: string;
  kind: InboxKind;
  id: string;
  revision: number;
  reload: () => void;
  close: () => void;
}) {
  const detail = useQuery({
    queryKey: ["session", scope, "contact-career", kind, id, revision],
    queryFn: ({ signal }) => getInbox(kind, id, signal),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (detail.isError)
    return (
      <p role="alert">
        Detail unavailable. <button onClick={() => void detail.refetch()}>Retry</button>{" "}
        <button onClick={close}>Back</button>
      </p>
    );
  if (detail.isPending) return <p role="status">Loading detail…</p>;
  return (
    <InboxDetailView
      key={`${id}:${revision}`}
      scope={scope}
      kind={kind}
      data={detail.data}
      revision={revision}
      reload={reload}
      close={close}
    />
  );
}
