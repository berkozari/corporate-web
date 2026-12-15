import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { blogKeys, listBlog, getBlogChoice, type ChoiceKind } from "../services/blog.api";

function ChoiceLabel({ scope, kind, id }: { scope: string; kind: ChoiceKind; id: string }) {
  // Resolve only a single selected label on demand; avoid a burst of 200 detail requests.
  const [requested, setRequested] = useState(false);
  const query = useQuery({
    queryKey: blogKeys.choice(scope, kind, id),
    queryFn: ({ signal }) => getBlogChoice(kind, id, signal),
    enabled: requested,
    retry: false,
  });
  return (
    <span className="break-all">
      {query.data ?? id}
      {!query.data && (
        <button
          type="button"
          className="ml-2 underline"
          disabled={query.isFetching}
          onClick={() => {
            setRequested(true);
            if (query.isError) void query.refetch();
          }}
        >
          {query.isFetching ? "Loading…" : query.isError ? "Retry name" : "Show name"}
        </button>
      )}
    </span>
  );
}
export function BlogChoicePicker({
  scope,
  kind,
  label,
  ids,
  onChange,
  multiple = false,
  activeOnly = false,
  disabled = false,
}: {
  scope: string;
  kind: ChoiceKind;
  label: string;
  ids: string[];
  onChange: (ids: string[]) => void;
  multiple?: boolean;
  activeOnly?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [applied, setApplied] = useState("");
  const [page, setPage] = useState(1);
  const [labels, setLabels] = useState<Record<string, string>>({});
  const params = {
    page,
    limit: 20,
    ...(applied ? { search: applied } : {}),
    ...(activeOnly && kind === "blog-authors" ? { isActive: "true" } : {}),
  };
  const query = useQuery({
    queryKey: blogKeys.list(scope, kind, params),
    queryFn: ({ signal }) => listBlog(kind, params, signal),
    enabled: open && !disabled,
    retry: false,
  });
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-2 rounded-md border p-3">
      <legend className="px-1 text-sm font-medium">{label}</legend>
      {!ids.length && <p className="text-sm text-muted-foreground">None selected</p>}
      {ids.length > 0 && (
        <ul className="max-h-52 space-y-1 overflow-auto text-sm">
          {ids.map((id) => (
            <li key={id} className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {labels[id] ?? query.data?.rows.find((row) => row.id === id)?.label ?? (
                  <ChoiceLabel scope={scope} kind={kind} id={id} />
                )}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={`Remove ${label} ${id}`}
                onClick={() => onChange(ids.filter((value) => value !== id))}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button type="button" variant="outline" onClick={() => setOpen(!open)}>
        {open ? `Close ${label} picker` : `Choose ${label}`}
      </Button>
      {open && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-sm">
              Search {label}
              <input
                className="rounded border bg-background px-2 py-1"
                maxLength={100}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    setApplied(search.trim());
                    setPage(1);
                  }
                }}
              />
            </label>
            <Button
              type="button"
              onClick={() => {
                setApplied(search.trim());
                setPage(1);
              }}
            >
              Find {label}
            </Button>
          </div>
          {query.isFetching && <p role="status">Loading choices…</p>}
          {query.isError && (
            <p role="alert">
              Unable to load choices.{" "}
              <Button type="button" onClick={() => void query.refetch()}>
                Retry
              </Button>
            </p>
          )}
          {!query.isError && !query.isFetching && query.data && (
            <>
              {!query.data.rows.length && <p>No matching records.</p>}
              <ul className="space-y-1">
                {query.data.rows.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-2">
                    <span className="text-sm break-all">
                      {row.label} ({row.slug}) {row.flag}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={ids.includes(row.id) || (multiple && ids.length >= 100)}
                      onClick={() => {
                        setLabels((old) => ({ ...old, [row.id]: row.label }));
                        onChange(multiple ? [...ids, row.id] : [row.id]);
                        if (!multiple) setOpen(false);
                      }}
                    >
                      Select {row.label}
                    </Button>
                  </li>
                ))}
              </ul>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage(page - 1)}
                >
                  Previous {label}
                </Button>
                <span>Page {page}</span>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!query.data.pagination.hasNextPage}
                  onClick={() => setPage(page + 1)}
                >
                  Next {label}
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </fieldset>
  );
}
