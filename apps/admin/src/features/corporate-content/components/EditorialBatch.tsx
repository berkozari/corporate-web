import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useBlocker } from "react-router-dom";
import type { CorporateEditorialBatch } from "@corporate-web/contracts";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/services/api/api-error";
import { activeScope, operationError } from "../utils/content-editor";
import {
  editorialChanges,
  makeEditorialBatch,
  makeEditorialDrafts,
  type EditorialDraft,
} from "../utils/editorial-batch";
import { saveEditorialBatch } from "../services/editorial.api";
import {
  contentConfig,
  contentKeys,
  recordLabel,
  type ContentKind,
  type ContentSummary,
} from "../services/content.api";

type Props = {
  scope: string;
  kind: ContentKind;
  rows: ContentSummary[];
  close: (saved?: number) => void;
};
export function EditorialBatch({ scope, kind, rows, close }: Props) {
  const client = useQueryClient();
  const [drafts, setDrafts] = useState(() => makeEditorialDrafts(rows));
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const changes = editorialChanges(rows, drafts);
  const dirty = changes.length > 0;
  const blocker = useBlocker(
    () => activeScope(scope) && (dirty || busy || pending.current || locked),
  );
  useEffect(() => {
    if (!dirty && !busy && !locked) return;
    function unload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", unload);
    return () => window.removeEventListener("beforeunload", unload);
  }, [dirty, busy, locked]);
  function patch(id: string, change: Partial<Omit<EditorialDraft, "id">>) {
    setDrafts((old) => old.map((draft) => (draft.id === id ? { ...draft, ...change } : draft)));
  }
  function bulk(change: Partial<Omit<EditorialDraft, "id">>) {
    setDrafts((old) =>
      old.map((draft) => (selected.includes(draft.id) ? { ...draft, ...change } : draft)),
    );
  }
  function leave() {
    if (pending.current) return;
    if (
      (!dirty && !locked) ||
      window.confirm("Discard unsaved editorial changes and reload the list?")
    )
      close();
  }
  async function save() {
    if (pending.current || locked || !dirty || !activeScope(scope)) return;
    let input: CorporateEditorialBatch;
    try {
      input = makeEditorialBatch(rows, drafts);
    } catch (cause) {
      setError(operationError(cause));
      return;
    }
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await saveEditorialBatch(kind, input);
      if (!activeScope(scope)) return;
      if (result.data.updated !== input.items.length)
        throw new Error("Unexpected editorial update count");
      await client.invalidateQueries({ queryKey: contentKeys.root(scope), refetchType: "none" });
      if (activeScope(scope)) close(result.data.updated);
    } catch (cause) {
      if (activeScope(scope)) {
        setLocked(true);
        setError(
          cause instanceof ApiError && (cause.status === 409 || cause.status === 404)
            ? "A record changed or was removed. No batch changes were saved. Return to the list to reload."
            : "The batch could not be confirmed. Return to the list and verify current values before retrying.",
        );
        void client.invalidateQueries({ queryKey: contentKeys.root(scope), refetchType: "none" });
      }
    } finally {
      pending.current = false;
      if (activeScope(scope)) setBusy(false);
    }
  }
  const disabled = busy || locked;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Editorial settings — {contentConfig[kind].label}</h1>
        <Button variant="outline" disabled={busy} onClick={leave}>
          Back to list
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Edit records on this page only. Equal positions are allowed; ties use record ID. Visibility
        and featured flags are editorial preferences, not publication.
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={disabled} className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setSelected(rows.map((row) => row.id))}
            >
              Select all on page
            </Button>
            <Button type="button" variant="outline" onClick={() => setSelected([])}>
              Clear selection
            </Button>
            <span>{selected.length} selected</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={!selected.length}
              onClick={() => bulk({ isVisible: true })}
            >
              Show selected
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!selected.length}
              onClick={() => bulk({ isVisible: false })}
            >
              Hide selected
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!selected.length}
              onClick={() => bulk({ isFeatured: true })}
            >
              Feature selected
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!selected.length}
              onClick={() => bulk({ isFeatured: false })}
            >
              Unfeature selected
            </Button>
          </div>
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted">
                <tr>
                  {["Select", "Content", "Position", "Visible", "Featured"].map((text) => (
                    <th scope="col" className="p-3" key={text}>
                      {text}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {drafts.map((draft, index) => {
                  const row = rows[index]!;
                  const label = `${recordLabel(kind, row)} (${index + 1})`;
                  return (
                    <tr key={draft.id} className="border-t">
                      <td className="p-3">
                        <input
                          type="checkbox"
                          aria-label={`Select ${label}`}
                          checked={selected.includes(draft.id)}
                          onChange={(event) => {
                            const checked = event.target.checked;
                            setSelected((old) =>
                              checked ? [...old, draft.id] : old.filter((id) => id !== draft.id),
                            );
                          }}
                        />
                      </td>
                      <td className="p-3">{recordLabel(kind, row)}</td>
                      <td className="p-3">
                        <input
                          aria-label={`Position ${label}`}
                          className="w-28 rounded-md border border-input bg-background p-2"
                          type="number"
                          required
                          min={0}
                          max={2147483647}
                          step={1}
                          value={draft.position}
                          onChange={(event) => patch(draft.id, { position: event.target.value })}
                        />
                      </td>
                      <td className="p-3">
                        <input
                          aria-label={`Visible ${label}`}
                          type="checkbox"
                          checked={draft.isVisible}
                          onChange={(event) => patch(draft.id, { isVisible: event.target.checked })}
                        />
                      </td>
                      <td className="p-3">
                        <input
                          aria-label={`Featured ${label}`}
                          type="checkbox"
                          checked={draft.isFeatured}
                          onChange={(event) =>
                            patch(draft.id, { isFeatured: event.target.checked })
                          }
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={!dirty || disabled}>
              Save editorial changes
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!dirty || disabled}
              onClick={() => {
                setDrafts(makeEditorialDrafts(rows));
                setError("");
              }}
            >
              Reset changes
            </Button>
            <span className="text-sm text-muted-foreground">{changes.length} changed records</span>
          </div>
        </fieldset>
      </form>
      {blocker.state === "blocked" && (
        <section
          role="alertdialog"
          aria-label="Unsaved editorial changes"
          className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-lg space-y-3 rounded-lg border bg-background p-4 shadow-lg"
        >
          <p>
            {busy
              ? "A request is in progress. Stay until it finishes."
              : "Leave and discard unsaved editorial changes?"}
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
