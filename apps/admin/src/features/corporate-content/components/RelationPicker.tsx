import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  contentKeys,
  getRelation,
  listRelations,
  type RelationKind,
} from "../services/content.api";

type Props = {
  scope: string;
  kind: RelationKind;
  label: string;
  value: string | null;
  required: boolean;
  immutable: boolean;
  disabled: boolean;
  onChange: (value: string | null) => void;
};
export function RelationPicker({
  scope,
  kind,
  label,
  value,
  required,
  immutable,
  disabled,
  onChange,
}: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [applied, setApplied] = useState("");
  const [page, setPage] = useState(1);
  const params = { page, limit: 10, ...(applied ? { search: applied } : {}) };
  const selected = useQuery({
    queryKey: contentKeys.relation(scope, kind, value),
    queryFn: ({ signal }) => {
      if (!value) throw new Error("Missing relation");
      return getRelation(kind, value, signal);
    },
    enabled: !!value,
    retry: false,
  });
  const options = useQuery({
    queryKey: contentKeys.relations(scope, kind, params),
    queryFn: ({ signal }) => listRelations(kind, params, signal),
    enabled: open && !immutable,
    retry: false,
  });
  return (
    <section className="space-y-2 rounded-md border p-3" aria-label={`${label} relation`}>
      <p className="text-sm font-medium">
        {label}
        {required ? " (required)" : " (optional)"}
      </p>
      <p className="text-sm break-all">{value ? (selected.data ?? value) : "Not selected"}</p>
      {value && selected.isError && (
        <p role="alert">Unable to load selected {label.toLowerCase()}.</p>
      )}
      {immutable ? (
        <p className="text-xs text-muted-foreground">
          This relation cannot be changed after creation.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={() => setOpen(!open)}
            >
              {open ? "Close selector" : `Select ${label.toLowerCase()}`}
            </Button>
            {!required && value && (
              <Button
                type="button"
                variant="outline"
                disabled={disabled}
                onClick={() => onChange(null)}
              >
                Remove {label.toLowerCase()}
              </Button>
            )}
          </div>
          {open && (
            <div className="space-y-2">
              <div className="flex gap-2">
                <input
                  aria-label={`Search ${label.toLowerCase()} records`}
                  className="min-w-0 flex-1 rounded border bg-background px-2 py-1"
                  value={search}
                  maxLength={100}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <Button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    setApplied(search.trim());
                    setPage(1);
                  }}
                >
                  Search
                </Button>
              </div>
              {options.isError ? (
                <p role="alert">
                  Unable to load choices.{" "}
                  <Button type="button" variant="outline" onClick={() => void options.refetch()}>
                    Retry
                  </Button>
                </p>
              ) : options.isPending ? (
                <p role="status">Loading choices...</p>
              ) : (
                <>
                  {!options.data.items.length && <p>No matching records.</p>}
                  <ul className="space-y-1">
                    {options.data.items.map((item) => (
                      <li key={item.id}>
                        <Button
                          type="button"
                          variant="outline"
                          className="h-auto w-full justify-start break-all whitespace-normal"
                          aria-pressed={item.id === value}
                          disabled={disabled}
                          onClick={() => {
                            onChange(item.id);
                            setOpen(false);
                          }}
                        >
                          {item.label}{" "}
                          <span className="text-xs text-muted-foreground">{item.id}</span>
                        </Button>
                      </li>
                    ))}
                  </ul>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={disabled || page === 1 || options.isFetching}
                      onClick={() => setPage(page - 1)}
                    >
                      Previous
                    </Button>
                    <span>Page {page}</span>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={
                        disabled ||
                        page >= 10000 ||
                        !options.data.pagination.hasNextPage ||
                        options.isFetching
                      }
                      onClick={() => setPage(page + 1)}
                    >
                      Next
                    </Button>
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
